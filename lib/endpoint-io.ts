import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Bulk import/export format (version 1). Export writes it; import accepts it or a bare array of endpoints.
 * Rules are inline: their condition holds action_status/action_body, so response_id is never needed.
 */
export type ExportedEndpoint = {
    name: string
    method: string
    path: string
    is_active?: boolean
    require_api_key?: boolean
    response?: { status_code?: number; headers?: Record<string, string>; body?: unknown; delay_ms?: number }
    rules?: { condition: Record<string, unknown> }[]
}
export type ExportFile = { version: 1; exported_at: string; endpoints: ExportedEndpoint[] }

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Parses and validates an import file. Throws with a message naming the first bad entry. */
export function parseImport(text: string): ExportedEndpoint[] {
    let data: unknown
    // AI replies usually wrap the JSON in a ```json fence; strip it so the reply can be pasted as-is.
    const json = text.trim().replace(/^```[a-z]*\s*\n/i, '').replace(/\n?```$/, '')
    try { data = JSON.parse(json) } catch { throw new Error('Not valid JSON.') }
    const list = Array.isArray(data) ? data : isObj(data) && Array.isArray(data.endpoints) ? data.endpoints : null
    if (!list) throw new Error('Expected an array of endpoints or { "endpoints": [...] }.')
    if (list.length === 0) throw new Error('The file has no endpoints.')
    if (list.length > 500) throw new Error('At most 500 endpoints per import.')

    const seen = new Set<string>()
    return list.map((raw, i) => {
        const at = `Endpoint ${i + 1}`
        if (!isObj(raw)) throw new Error(`${at} is not an object.`)
        const method = String(raw.method ?? 'GET').toUpperCase()
        if (!METHODS.includes(method)) throw new Error(`${at}: method must be one of ${METHODS.join(', ')}.`)
        if (typeof raw.path !== 'string' || !raw.path.trim()) throw new Error(`${at}: "path" is required.`)
        const path = '/' + raw.path.trim().replace(/^\/+/, '')
        const key = `${method} ${path}`
        if (seen.has(key)) throw new Error(`${at}: ${key} appears twice in the file.`)
        seen.add(key)

        const r = isObj(raw.response) ? raw.response : {}
        const status = r.status_code == null ? 200 : Number(r.status_code)
        if (!Number.isInteger(status) || status < 100 || status > 599) throw new Error(`${at}: status_code must be 100–599.`)
        if (r.headers != null && !isObj(r.headers)) throw new Error(`${at}: response.headers must be an object.`)
        if (raw.rules != null && !Array.isArray(raw.rules)) throw new Error(`${at}: "rules" must be an array.`)
        const rules = ((raw.rules as unknown[] | undefined) ?? []).map((rule, j) => {
            const condition = isObj(rule) && isObj(rule.condition) ? rule.condition : null
            if (!condition) throw new Error(`${at}, rule ${j + 1}: "condition" object is required.`)
            return { condition }
        })

        return {
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : key,
            method,
            path,
            is_active: raw.is_active !== false,
            require_api_key: raw.require_api_key === true,
            response: {
                status_code: status,
                headers: (r.headers as Record<string, string> | undefined) ?? { 'Content-Type': 'application/json' },
                body: r.body ?? {},
                delay_ms: Math.min(30000, Math.max(0, Number(r.delay_ms) || 0)),
            },
            rules,
        }
    })
}

/** Inserts endpoints (with response and rules) into a team, skipping method+path pairs it already has. */
export async function importEndpoints(supabase: SupabaseClient, teamId: string, items: ExportedEndpoint[]) {
    const { data: existing, error: exErr } = await supabase.from('endpoints').select('method, path').eq('team_id', teamId)
    if (exErr) throw exErr
    const taken = new Set((existing ?? []).map(e => `${e.method} ${e.path}`))
    const todo = items.filter(e => !taken.has(`${e.method} ${e.path}`))
    if (todo.length === 0) return { added: 0, skipped: items.length }

    const { data: created, error } = await supabase
        .from('endpoints')
        .insert(todo.map(e => ({ team_id: teamId, name: e.name, method: e.method, path: e.path, is_active: e.is_active, require_api_key: e.require_api_key })))
        .select('id, method, path')
    if (error) throw error
    // Match by method+path (unique within the import) rather than trusting row order.
    const idOf = new Map(created.map(c => [`${c.method} ${c.path}`, c.id as string]))

    // No transaction: if a later insert fails, delete the endpoints just created (responses and
    // rules cascade) so nothing is left half-imported, then rethrow.
    try {
        const { error: resErr } = await supabase.from('endpoint_responses').insert(
            todo.map(e => ({ endpoint_id: idOf.get(`${e.method} ${e.path}`), ...e.response })),
        )
        if (resErr) throw resErr
        const rules = todo.flatMap(e => (e.rules ?? []).map((r, i) => ({ endpoint_id: idOf.get(`${e.method} ${e.path}`), condition: r.condition, priority: i })))
        if (rules.length) {
            const { error: ruleErr } = await supabase.from('response_rules').insert(rules)
            if (ruleErr) throw ruleErr
        }
    } catch (e) {
        await supabase.from('endpoints').delete().in('id', [...idOf.values()])
        throw e
    }
    return { added: todo.length, skipped: items.length - todo.length }
}

/** Every endpoint the user can see, in the import format. */
export async function exportEndpoints(supabase: SupabaseClient): Promise<ExportFile> {
    const { data, error } = await supabase
        .from('endpoints')
        .select('name, method, path, is_active, require_api_key, endpoint_responses!endpoint_id(status_code, headers, body, delay_ms), response_rules!endpoint_id(condition, priority)')
        .order('created_at', { ascending: true })
    if (error) throw error
    return {
        version: 1,
        exported_at: new Date().toISOString(),
        endpoints: (data ?? []).map(e => ({
            name: e.name,
            method: e.method,
            path: e.path,
            is_active: e.is_active,
            require_api_key: e.require_api_key,
            response: e.endpoint_responses?.[0] ?? undefined,
            rules: [...(e.response_rules ?? [])].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)).map(r => ({ condition: r.condition })),
        })),
    }
}
