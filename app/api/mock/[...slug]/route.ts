import { NextRequest, NextResponse, after } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { SLUG_RE } from '@/lib/mock-url'

type Ctx = { params: Promise<{ slug: string[] }> }

export const GET = (req: NextRequest, ctx: Ctx) => handleRequest(req, ctx.params)
export const POST = GET
export const PUT = GET
export const DELETE = GET
export const PATCH = GET
export const OPTIONS = GET

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REDACTED_HEADERS = new Set(['authorization', 'cookie', 'x-api-key'])

function redactHeaders(req: NextRequest) {
    const out: Record<string, string> = {}
    req.headers.forEach((v, k) => { out[k] = REDACTED_HEADERS.has(k) ? '[redacted]' : v })
    return out
}

// CORS in one place: every response (mock, 404, 429, errors) gets these defaults unless a
// mock rule/response already set that header. Preflights never reach the lookup.
async function handleRequest(req: NextRequest, paramsPromise: Promise<{ slug: string[] }>) {
    const cors: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') ?? '*',
        'Access-Control-Max-Age': '86400',
    }
    if (req.method === 'OPTIONS') return new NextResponse(null, { status: 204, headers: cors })
    let res: NextResponse
    try {
        res = await mock(req, paramsPromise)
    } catch (e) {
        console.error("[Mock] Unhandled:", e)
        res = NextResponse.json({ error: "Internal error" }, { status: 500 })
    }
    for (const [k, v] of Object.entries(cors)) if (!res.headers.has(k)) res.headers.set(k, v)
    return res
}

async function mock(req: NextRequest, paramsPromise: Promise<{ slug: string[] }>) {
    const startTime = performance.now()
    const { slug } = await paramsPromise
    const method = req.method

    const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey } = process.env
    if (!url || !anonKey) {
        console.error("[Mock] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY")
        return new NextResponse("Server Configuration Error: Missing Supabase env", { status: 500 })
    }
    // Anon key only: reads go through the SECURITY DEFINER rpc get_mock_endpoint, which returns
    // endpoint + rules + responses + a key_ok flag (API key values never leave the database).
    const supabase = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const sentKey = req.headers.get('x-api-key')

    const find = async (path: string, team?: { id: string } | { slug: string }) => {
        const { data, error } = await supabase.rpc('get_mock_endpoint', {
            p_path: path,
            p_method: method,
            p_team_id: team && 'id' in team ? team.id : null,
            p_team_slug: team && 'slug' in team ? team.slug : null,
            p_api_key: sentKey,
        })
        return { data: (data ?? []) as any[], error }
    }

    // URLs: /api/mock/<team_id>/<path>, /api/mock/<team_slug>/<path>, or legacy /api/mock/<path>
    // (works while only one team has that path). A slug-shaped first segment that matches no
    // endpoint falls back to the legacy lookup, so old /api/mock/car/home links keep working.
    const rest = '/' + slug.slice(1).join('/')
    const full = '/' + slug.join('/')
    let mockPath = full
    let result: Awaited<ReturnType<typeof find>> | null = null
    if (UUID_RE.test(slug[0])) {
        mockPath = rest
        result = await find(rest, { id: slug[0] })
    } else {
        if (slug.length > 1 && SLUG_RE.test(slug[0])) {
            result = await find(rest, { slug: slug[0] })
            if (!result.error && result.data?.length) mockPath = rest
        }
        // Also covers a missing teams.slug column (migration not run yet): result.error → legacy.
        if (!result || result.error || !result.data?.length) result = await find(full)
    }
    const { data: matches, error: lookupError } = result
    const lookupDone = performance.now()

    if (lookupError) {
        console.error("[Mock] Lookup Error:", lookupError)
        return NextResponse.json({ error: "Lookup failed" }, { status: 500 })
    }
    if (!matches || matches.length === 0) {
        return NextResponse.json({ error: "Endpoint not found", path: mockPath, method }, { status: 404 })
    }
    if (matches.length > 1) {
        return NextResponse.json({
            error: "Ambiguous path: several teams define this endpoint. Use /api/mock/<team_id or team name>" + mockPath,
        }, { status: 409 })
    }
    const endpoint = matches[0]

    if (!endpoint.is_active) {
        return NextResponse.json({ error: "Endpoint is paused" }, { status: 503 })
    }

    const rules: any[] = endpoint.response_rules ?? []
    const responses: any[] = endpoint.endpoint_responses ?? []
    let bodyMs = 0 // time spent waiting for the caller to upload the request body

    // API key: only endpoints marked require_api_key need one of the team's active keys.
    if (!endpoint.key_ok) {
        return NextResponse.json({ error: "Missing or invalid x-api-key header" }, { status: 401 })
    }

    if (endpoint.rate_limited) {
        after(async () => {
            const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
            await anon.from('request_logs').insert({
                endpoint_id: endpoint.id, method, status_code: 429,
                duration_ms: Math.max(1, Math.round(performance.now() - startTime)),
                headers: redactHeaders(req), body: null, query_params: Object.fromEntries(req.nextUrl.searchParams),
            })
        })
        return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: { 'Retry-After': '60' } })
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
        `db;dur=${ms(lookupDone - startTime)};desc="supabase lookup"`,
        `body;dur=${ms(bodyMs)};desc="request body upload"`,
        `delay;dur=${selectedResponse.delay_ms || 0};desc="configured delay"`,
        `total;dur=${ms(totalMs)}`,
        `region;desc="${process.env.VERCEL_REGION ?? 'local'}"`,
    ].join(', ')

    const logHeaders = redactHeaders(req)

    // Logs are written with the anon key: RLS allows anon inserts for active endpoints only.
    // Anon can't SELECT request_logs, so no .select() here; a failed insert must not break the mock.
    // after(): the insert runs once the response is sent, so the caller doesn't wait on it.
    const log = {
        endpoint_id: endpoint.id,
        method,
        status_code: responseStatus,
        duration_ms: Math.max(1, Math.round(totalMs)),
        headers: logHeaders,
        body: logBody,
        query_params: Object.fromEntries(req.nextUrl.searchParams),
    }
    after(async () => {
        const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
        const { error: logError } = await anon.from('request_logs').insert(log)
        if (logError) console.error("[Mock] Log Insert Error:", logError)
    })

    return NextResponse.json(selectedResponse.body, {
        status: responseStatus,
        headers: responseHeaders,
    })
}
