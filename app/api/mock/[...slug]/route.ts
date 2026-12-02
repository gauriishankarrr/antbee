import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'

type Ctx = { params: Promise<{ slug: string[] }> }

export const GET = (req: NextRequest, ctx: Ctx) => handleRequest(req, ctx.params)
export const POST = GET
export const PUT = GET
export const DELETE = GET
export const PATCH = GET

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REDACTED_HEADERS = new Set(['authorization', 'cookie', 'x-api-key'])

async function handleRequest(req: NextRequest, paramsPromise: Promise<{ slug: string[] }>) {
    const startTime = performance.now()
    const { slug } = await paramsPromise
    const method = req.method

    const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env
    if (!url || !anonKey || !serviceKey) {
        console.error("[Mock] Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY")
        return new NextResponse("Server Configuration Error: Missing Supabase env", { status: 500 })
    }
    // Reads need the service role: RLS hides endpoints/rules/responses/api_keys from anon callers.
    const supabase = createAdminClient()

    // URLs are /api/mock/<team_id>/<path>. Legacy /api/mock/<path> still works while the path is unambiguous.
    const teamId = UUID_RE.test(slug[0]) ? slug[0] : null
    const mockPath = '/' + (teamId ? slug.slice(1) : slug).join('/')

    // 1. Find Endpoint
    let query = supabase
        .from('endpoints')
        .select('id, team_id, is_active, method, require_api_key')
        .eq('path', mockPath)
        .eq('method', method)
    if (teamId) query = query.eq('team_id', teamId)
    const { data: matches } = await query.limit(2)
    const lookupDone = performance.now()

    if (!matches || matches.length === 0) {
        return NextResponse.json({ error: "Endpoint not found", path: mockPath, method }, { status: 404 })
    }
    if (matches.length > 1) {
        return NextResponse.json({
            error: "Ambiguous path: several teams define this endpoint. Use /api/mock/<team_id>" + mockPath,
        }, { status: 409 })
    }
    const endpoint = matches[0]

    if (!endpoint.is_active) {
        return NextResponse.json({ error: "Endpoint is paused" }, { status: 503 })
    }

    // 2-3. API keys (only if required), rules and responses are independent: fetch in parallel.
    const [{ data: keys }, { data: rules }, { data: responses }] = await Promise.all([
        endpoint.require_api_key
            ? supabase.from('api_keys').select('key').eq('team_id', endpoint.team_id).eq('is_active', true)
            : Promise.resolve({ data: null }),
        supabase.from('response_rules').select('*').eq('endpoint_id', endpoint.id).order('priority', { ascending: true }),
        supabase.from('endpoint_responses').select('*').eq('endpoint_id', endpoint.id).order('created_at', { ascending: true }),
    ])
    const dataDone = performance.now()
    let bodyMs = 0 // time spent waiting for the caller to upload the request body

    // API key: only endpoints marked require_api_key need one of the team's active keys.
    if (endpoint.require_api_key && !keys?.some(k => k.key === req.headers.get('x-api-key'))) {
        return NextResponse.json({ error: "Missing or invalid x-api-key header" }, { status: 401 })
    }

    if (!responses || responses.length === 0) {
        return NextResponse.json({ message: "No response configured" }, { status: 200 })
    }

    // 4. Evaluate Rules
    let selectedResponse = responses[0]
    let matchedRuleId: string | null = null

    if (rules && rules.length > 0) {
        let requestBodyJson: any = null
        if (rules.some((r: any) => r.condition.type === 'body')) {
            try {
                const t = performance.now()
                requestBodyJson = await req.clone().json()
                bodyMs += performance.now() - t
            } catch {
                // Non-JSON body: body rules see no value
            }
        }

        for (const rule of rules) {
            let matched = false
            const { type, key, operator, value } = rule.condition

            let actualValue: any = null
            if (type === 'header') {
                actualValue = req.headers.get(key)
            } else if (type === 'query') {
                actualValue = req.nextUrl.searchParams.get(key)
            } else if (type === 'body' && requestBodyJson) {
                actualValue = key.split('.').reduce((o: any, k: string) => (o ? o[k] : null), requestBodyJson)
            }

            if (actualValue !== null && actualValue !== undefined) {
                const strActual = String(actualValue)
                const strValue = String(value)

                if (operator === 'equals' && strActual === strValue) matched = true
                else if (operator === 'not_equals' && strActual !== strValue) matched = true
                else if (operator === 'contains' && strActual.includes(strValue)) matched = true
                else if (operator === 'exists') matched = true
                else if (operator === 'deep_equals') {
                    try {
                        if (JSON.stringify(actualValue) === JSON.stringify(JSON.parse(value))) matched = true
                    } catch {
                        if (strActual === strValue) matched = true
                    }
                }
            } else if (operator === 'not_equals') {
                // A missing field counts as "not equal" so blocking rules still fire.
                matched = true
            }

            if (!matched) continue

            matchedRuleId = rule.id
            const condition = rule.condition as any
            if (condition.action_status || condition.action_body) {
                let body = selectedResponse.body
                try {
                    if (condition.action_body) body = JSON.parse(condition.action_body)
                } catch { body = { error: "Invalid Rule Body JSON", raw: condition.action_body } }

                selectedResponse = {
                    ...selectedResponse,
                    status_code: condition.action_status ? parseInt(condition.action_status) : selectedResponse.status_code,
                    body,
                }
                break
            }
            if (rule.response_id) {
                const target = responses.find((r: any) => r.id === rule.response_id)
                if (target) {
                    selectedResponse = target
                    break
                }
            }
        }
    }

    // 5. Delay
    if (selectedResponse.delay_ms > 0) {
        await new Promise(resolve => setTimeout(resolve, selectedResponse.delay_ms))
    }

    const responseStatus = selectedResponse.status_code || 200
    const responseHeaders: Record<string, string> = { ...(selectedResponse.headers || {}) }
    responseHeaders['X-AntBee-Rules-Count'] = String(rules?.length ?? 0)
    if (matchedRuleId) responseHeaders['X-AntBee-Matched-Rule'] = matchedRuleId

    // 6. Log
    let logBody = null
    try {
        const t = performance.now()
        const text = await req.clone().text()
        bodyMs += performance.now() - t
        if (text) {
            try { logBody = JSON.parse(text) } catch { logBody = { raw: text.slice(0, 1000) } }
        }
    } catch { /* ignore body read errors */ }

    // Per-step timing, visible in browser dev tools (Timing tab) or `curl -i`.
    const totalMs = performance.now() - startTime
    const ms = (n: number) => n.toFixed(1)
    responseHeaders['Server-Timing'] = [
        `lookup;dur=${ms(lookupDone - startTime)};desc="endpoint lookup"`,
        `data;dur=${ms(dataDone - lookupDone)};desc="rules, responses, keys"`,
        `body;dur=${ms(bodyMs)};desc="request body upload"`,
        `delay;dur=${selectedResponse.delay_ms || 0};desc="configured delay"`,
        `total;dur=${ms(totalMs)}`,
        `region;desc="${process.env.VERCEL_REGION ?? 'local'}"`,
    ].join(', ')

    const logHeaders: Record<string, string> = {}
    req.headers.forEach((v, k) => { logHeaders[k] = REDACTED_HEADERS.has(k) ? '[redacted]' : v })

    // Logs are written with the anon key: RLS allows anon inserts for active endpoints only.
    // Anon can't SELECT request_logs, so no .select() here; a failed insert must not break the mock.
    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error: logError } = await anon.from('request_logs').insert({
        endpoint_id: endpoint.id,
        method,
        status_code: responseStatus,
        duration_ms: Math.max(1, Math.round(totalMs)),
        headers: logHeaders,
        body: logBody,
        query_params: Object.fromEntries(req.nextUrl.searchParams),
    })
    if (logError) console.error("[Mock] Log Insert Error:", logError)

    return NextResponse.json(selectedResponse.body, {
        status: responseStatus,
        headers: responseHeaders,
    })
}
