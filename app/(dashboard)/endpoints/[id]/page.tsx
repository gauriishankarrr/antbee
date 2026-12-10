"use client"

import { Shimmer } from '@/components/dashboard/page-shell'
import { toast } from "sonner"
import { use, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { mockUrl as buildMockUrl } from '@/lib/mock-url'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ArrowLeft, Braces, Check, Copy, KeyRound, Play, Plus, X } from 'lucide-react'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { ResponseRules, ruleProblem, StatusSelect, statusColor, type Rule } from '@/components/dashboard/response-rules'
import { RequestLogs } from '@/components/dashboard/request-logs'
import { SchemaValidation } from '@/components/dashboard/schema-validation'

type Endpoint = {
    id: string
    team_id: string
    name: string
    method: string
    path: string
    is_active: boolean
    require_api_key: boolean
    rate_limit_per_min: number | null
}

type Header = { key: string; value: string }

// Everything the Save button writes. Compared as JSON to know if there are unsaved changes.
type Draft = { responseId: string; status: string; delay: number; headers: Header[]; body: string; rules: Rule[] }

const DEFAULT_DRAFT: Draft = {
    responseId: '',
    status: '200',
    delay: 0,
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    body: JSON.stringify({ message: 'Hello World' }, null, 2),
    rules: [],
}

const TAB = "rounded-none border-b-2 border-transparent px-3 h-11 text-xs font-medium uppercase tracking-wide data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"

export default function EndpointDetailsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params)
    const supabase = createClient()
    const [endpoint, setEndpoint] = useState<Endpoint | null>(null)
    const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT)
    const [saved, setSaved] = useState<Draft>(DEFAULT_DRAFT)
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [schemaCode, setSchemaCode] = useState('')
    const [schemaLanguage, setSchemaLanguage] = useState<'swift' | 'kotlin'>('swift')
    const [tab, setTab] = useState('body')
    const [teamSlug, setTeamSlug] = useState<string | null>(null)
    const [editing, setEditing] = useState('default') // 'default' or a rule id: what the JSON editor shows

    const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }))
    const isDirty = JSON.stringify(draft) !== JSON.stringify(saved)

    let jsonError: string | null = null
    let parsedBody: unknown = null
    try { parsedBody = JSON.parse(draft.body) } catch (e) { jsonError = (e as Error).message }
    const invalidRules = draft.rules.filter(r => ruleProblem(r)).length

    // JSON editor target: the default body, or one rule's body (empty = rule keeps the default body).
    const editingRule = draft.rules.find(r => r.id === editing)
    const editorValue = editingRule ? (editingRule.condition.action_body ?? '') : draft.body
    let editorError: string | null = editingRule ? null : jsonError
    if (editingRule && editorValue.trim()) {
        try { JSON.parse(editorValue) } catch (e) { editorError = (e as Error).message }
    }
    const setEditorValue = (v: string) => editingRule
        ? set('rules', draft.rules.map(r => r.id === editing ? { ...r, condition: { ...r.condition, action_body: v } } : r))
        : set('body', v)
    const editRuleBody = (ruleId: string) => {
        const rule = draft.rules.find(r => r.id === ruleId)
        // Start an empty rule body from a copy of the default body.
        if (rule && !rule.condition.action_body?.trim()) {
            set('rules', draft.rules.map(r => r.id === ruleId ? { ...r, condition: { ...r.condition, action_body: draft.body } } : r))
        }
        setEditing(ruleId)
        setTab('body')
    }

    useEffect(() => {
        (async () => {
            const [{ data: ep }, { data: responses }, { data: rules }, { data: teams }] = await Promise.all([
                supabase.from('endpoints').select('*').eq('id', id).single(),
                supabase.from('endpoint_responses').select('*').eq('endpoint_id', id).order('created_at', { ascending: true }).limit(1),
                supabase.from('response_rules').select('*').eq('endpoint_id', id).order('priority', { ascending: true }),
                // Fails harmlessly (data null) until the teams.slug migration has run.
                supabase.from('teams').select('id, slug'),
            ])
            setEndpoint(ep)
            setTeamSlug(teams?.find(t => t.id === ep?.team_id)?.slug ?? null)
            let r = responses?.[0]
            // No response row yet (endpoint made before defaults were saved): create it now.
            // Otherwise the page shows "Saved" for a draft that was never stored, and Save stays
            // disabled until the user edits something.
            if (!r && ep) {
                const { data: created } = await supabase.from('endpoint_responses').insert({
                    endpoint_id: id,
                    status_code: Number(DEFAULT_DRAFT.status),
                    headers: Object.fromEntries(DEFAULT_DRAFT.headers.map(h => [h.key, h.value])),
                    body: JSON.parse(DEFAULT_DRAFT.body),
                    delay_ms: DEFAULT_DRAFT.delay,
                }).select().single()
                if (created) r = created
            }
            const loaded: Draft = r ? {
                responseId: r.id,
                status: String(r.status_code ?? 200),
                delay: r.delay_ms ?? 0,
                headers: Object.entries(r.headers ?? {}).map(([key, value]) => ({ key, value: String(value) })),
                body: JSON.stringify(r.body, null, 2),
                rules: (rules ?? []) as Rule[],
            } : { ...DEFAULT_DRAFT, rules: (rules ?? []) as Rule[] }
            setDraft(loaded)
            setSaved(loaded)
            setIsLoading(false)
        })()
    }, [id, supabase])

    const handleSave = useCallback(async () => {
        if (jsonError) return toast.error("Response body is not valid JSON")
        if (invalidRules) return toast.error(`Fix ${invalidRules} rule${invalidRules > 1 ? 's' : ''} before saving`)
        setIsSaving(true)
        try {
            // 1. Default response
            const payload = {
                endpoint_id: id,
                status_code: Number(draft.status) || 200,
                headers: Object.fromEntries(draft.headers.filter(h => h.key.trim()).map(h => [h.key.trim(), h.value])),
                body: parsedBody,
                delay_ms: draft.delay,
            }
            let responseId = draft.responseId
            if (responseId) {
                const { error } = await supabase.from('endpoint_responses').update(payload).eq('id', responseId)
                if (error) throw error
            } else {
                const { data, error } = await supabase.from('endpoint_responses').insert(payload).select('id').single()
                if (error) throw error
                responseId = data.id
            }

            // 2. Rules: delete removed ones, upsert the rest with priority = position.
            const removed = saved.rules.map(r => r.id).filter(rid => !draft.rules.some(r => r.id === rid))
            if (removed.length) {
                const { error } = await supabase.from('response_rules').delete().in('id', removed)
                if (error) throw error
            }
            let rules: Rule[] = []
            if (draft.rules.length) {
                const rows = draft.rules.map((r, i) => ({
                    ...(r.id.startsWith('temp-') ? {} : { id: r.id }),
                    endpoint_id: id,
                    condition: r.condition,
                    response_id: r.response_id || null,
                    priority: i,
                }))
                // defaultToNull: false lets new rows (no id) take the column default.
                const { data, error } = await supabase.from('response_rules').upsert(rows, { defaultToNull: false }).select()
                if (error) throw error
                rules = (data as Rule[]).sort((a, b) => a.priority - b.priority)
            }

            // New rules get real ids on save; keep the editor on the same rule.
            const editingIdx = draft.rules.findIndex(r => r.id === editing)
            if (editingIdx >= 0 && rules[editingIdx]) setEditing(rules[editingIdx].id)

            const next = { ...draft, responseId, status: String(payload.status_code), rules }
            setDraft(next)
            setSaved(next)
            toast.success("Saved")
        } catch (e) {
            toast.error("Save failed: " + (e as Error).message)
        } finally {
            setIsSaving(false)
        }
    }, [draft, saved, id, jsonError, invalidRules, parsedBody, supabase, editing])

    // Cmd/Ctrl+S saves; warn before leaving with unsaved changes.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (isDirty && !isSaving) handleSave() }
        }
        const onUnload = (e: BeforeUnloadEvent) => { if (isDirty) e.preventDefault() }
        window.addEventListener('keydown', onKey)
        window.addEventListener('beforeunload', onUnload)
        return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onUnload) }
    }, [isDirty, isSaving, handleSave])

    // Saved immediately: these change who can call the endpoint, not the response.
    const updateEndpoint = async (patch: Partial<Endpoint>, message: string) => {
        const { error } = await supabase.from('endpoints').update(patch).eq('id', id)
        if (error) return toast.error("Failed to update endpoint: " + error.message)
        setEndpoint(ep => ep && { ...ep, ...patch })
        toast.success(message)
    }

    const mockUrl = endpoint ? buildMockUrl(typeof window === 'undefined' ? '' : window.location.origin, { id: endpoint.team_id, slug: teamSlug }, endpoint.path) : ''

    const [copied, setCopied] = useState(false)
    const copyUrl = async () => {
        try { await navigator.clipboard.writeText(mockUrl) } catch { return toast.error("Could not copy. Copy the URL manually.") }
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
    }

    const handleTest = async () => {
        if (!endpoint) return
        if (isDirty) toast.warning("Testing the saved version. Save to test your changes.")
        let apiKey: string | undefined
        if (endpoint.require_api_key) {
            const { data: keys } = await supabase.from('api_keys').select('key').eq('team_id', endpoint.team_id).eq('is_active', true).limit(1)
            apiKey = keys?.[0]?.key
            if (!apiKey) return toast.error("This endpoint requires an API key, but your team has none. Create one in Settings.")
        }
        try {
            const res = await fetch(mockUrl, { method: endpoint.method, headers: apiKey ? { 'x-api-key': apiKey } : undefined })
            const text = await res.text()
            const ruleId = res.headers.get('X-AntBee-Matched-Rule')
            const ruleNo = saved.rules.findIndex(r => r.id === ruleId) + 1
            toast[res.ok ? 'success' : 'error'](`${res.status} · ${ruleId ? `matched rule ${ruleNo || ''}` : 'default response'}`, {
                description: text.length > 140 ? text.slice(0, 140) + '…' : text,
                action: endpoint.method === 'GET' && !apiKey ? { label: 'Open', onClick: () => window.open(mockUrl, '_blank') } : undefined,
            })
        } catch (e) {
            toast.error("Request failed: " + (e as Error).message)
        }
    }

    if (isLoading) return (
        <div className="flex h-full flex-col">
            <div className="h-16 border-b bg-card px-6 flex items-center gap-3"><Shimmer className="h-8 w-8" /><div className="space-y-2"><Shimmer className="h-4 w-40" /><Shimmer className="h-2.5 w-56 opacity-60" /></div></div>
            <div className="flex-1 grid lg:grid-cols-[minmax(26rem,34rem)_1fr]">
                <div className="border-r p-6 space-y-4"><Shimmer className="h-3 w-28" /><Shimmer className="h-9" /><Shimmer className="h-9" /><Shimmer className="h-24" /></div>
                <div className="p-6 space-y-3">{Array.from({ length: 14 }, (_, i) => <Shimmer key={i} className="h-3" />)}</div>
            </div>
        </div>
    )
    if (!endpoint) return <div className="p-8 text-sm">Endpoint not found. <Link href="/endpoints" className="underline">Back to endpoints</Link></div>

    const status = Number(draft.status) || 200

    return (
        <div className="flex flex-col h-full overflow-hidden bg-background">

            {/* Top bar */}
            <header className="flex flex-wrap items-center gap-x-3 gap-y-3 min-h-16 px-4 md:px-6 py-3 border-b bg-card shrink-0">
                <Button variant="ghost" size="icon" className="h-8 w-8 -ml-1" asChild>
                    <Link href="/endpoints" aria-label="Back to endpoints"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <h1 className="text-base font-semibold truncate">{endpoint.name}</h1>
                        {!endpoint.is_active && <Badge variant="secondary" className="text-[10px]">Paused</Badge>}
                        {endpoint.require_api_key && <KeyRound className="h-3.5 w-3.5 text-muted-foreground" aria-label="API key required" />}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 max-w-full">
                        <Badge variant={endpoint.method.toLowerCase() as 'get'} className="uppercase px-1.5 py-0 text-[10px]">{endpoint.method}</Badge>
                        <span className="font-mono text-xs text-muted-foreground truncate" title={mockUrl}>{mockUrl}</span>
                        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px] shrink-0" onClick={copyUrl}>
                            {copied ? <><Check className="h-3 w-3 mr-1" />Copied</> : <><Copy className="h-3 w-3 mr-1" />Copy URL</>}
                        </Button>
                    </div>
                    {!teamSlug && (
                        <Link href="/settings" className="text-[11px] text-primary hover:underline">
                            Use a team name instead of the ID in this URL →
                        </Link>
                    )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                    <label className="flex items-center gap-2 h-8 px-3 rounded-md border text-xs font-medium cursor-pointer">
                        <Switch
                            checked={endpoint.is_active}
                            onCheckedChange={v => updateEndpoint({ is_active: v }, v ? "Endpoint is live" : "Endpoint paused (returns 503)")}
                        />
                        {endpoint.is_active ? 'Live' : 'Paused'}
                    </label>
                    <Button variant="outline" size="sm" onClick={handleTest}>
                        <Play className="h-3.5 w-3.5 mr-1.5" /> Test
                    </Button>
                    <Button size="sm" onClick={handleSave} disabled={!isDirty || isSaving} className="min-w-[7.5rem]">
                        {isSaving ? "Saving…" : isDirty ? <><span className="h-1.5 w-1.5 rounded-full bg-current mr-2" />Save changes</> : <><Check className="h-3.5 w-3.5 mr-1.5" />Saved</>}
                    </Button>
                </div>
            </header>

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(26rem,34rem)_1fr] min-h-0 overflow-y-auto lg:overflow-hidden">
                {/* Left: default response settings */}
                <aside className="border-b lg:border-b-0 lg:border-r bg-muted/10 divide-y lg:overflow-y-auto">
                    <section className="p-6 space-y-5">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Default response</h2>

                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Status code</Label>
                            <StatusSelect value={draft.status} onChange={v => set('status', v)} />
                        </div>

                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-medium" htmlFor="delay">Delay</Label>
                                <div className="flex items-center gap-1">
                                    <Input
                                        id="delay"
                                        type="number"
                                        min={0}
                                        max={30000}
                                        step={50}
                                        value={draft.delay}
                                        onChange={e => set('delay', Math.min(30000, Math.max(0, Number(e.target.value) || 0)))}
                                        className="h-8 w-20 text-xs font-mono text-right"
                                    />
                                    <span className="text-xs text-muted-foreground">ms</span>
                                </div>
                            </div>
                            <Slider value={[Math.min(draft.delay, 3000)]} max={3000} step={50} onValueChange={v => set('delay', v[0])} />
                        </div>
                    </section>

                    <section className="p-6 space-y-3">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Headers</h2>
                            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => set('headers', [...draft.headers, { key: '', value: '' }])}>
                                <Plus className="h-3 w-3 mr-1" /> Add
                            </Button>
                        </div>
                        {draft.headers.length === 0 && <p className="text-xs text-muted-foreground">No headers.</p>}
                        {draft.headers.map((h, i) => (
                            <div key={i} className="grid grid-cols-[1fr_1fr_2rem] gap-2 items-center group">
                                <Input
                                    aria-label="Header name"
                                    value={h.key}
                                    placeholder="Name"
                                    onChange={e => set('headers', draft.headers.map((x, j) => j === i ? { ...x, key: e.target.value } : x))}
                                    className="h-8 text-xs font-mono"
                                />
                                <Input
                                    aria-label="Header value"
                                    value={h.value}
                                    placeholder="Value"
                                    onChange={e => set('headers', draft.headers.map((x, j) => j === i ? { ...x, value: e.target.value } : x))}
                                    className="h-8 text-xs font-mono"
                                />
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label="Remove header"
                                    onClick={() => set('headers', draft.headers.filter((_, j) => j !== i))}>
                                    <X className="h-3 w-3" />
                                </Button>
                            </div>
                        ))}
                    </section>

                    <section className="p-6">
                        <ResponseRules rules={draft.rules} onChange={rules => set('rules', rules)} defaultStatus={status} editingId={editingRule ? editing : ''} onEditBody={editRuleBody} />
                    </section>

                    <section className="p-6 space-y-3">
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access</h2>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <Label htmlFor="require-api-key" className="text-xs font-medium">Require API key</Label>
                                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                                    {endpoint.require_api_key ? 'Callers must send a team key in the x-api-key header.' : 'Public: anyone with the URL can call it.'}
                                </p>
                            </div>
                            <Switch
                                id="require-api-key"
                                checked={endpoint.require_api_key}
                                onCheckedChange={v => updateEndpoint({ require_api_key: v }, v ? "API key now required" : "Endpoint is now public")}
                            />
                        </div>
                        <div className="flex items-start justify-between gap-4 pt-2">
                            <div>
                                <Label htmlFor="rate-limit" className="text-xs font-medium">Rate limit (requests / minute)</Label>
                                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                                    Over the limit, callers get 429. Empty = unlimited.
                                </p>
                            </div>
                            <Input
                                id="rate-limit"
                                type="number"
                                min={1}
                                max={100000}
                                placeholder="∞"
                                className="w-24 h-8 text-xs"
                                defaultValue={endpoint.rate_limit_per_min ?? ''}
                                onBlur={e => {
                                    const n = e.target.value === '' ? null : Math.floor(Number(e.target.value))
                                    if (n !== null && !(n >= 1 && n <= 100000)) return toast.error("Rate limit must be 1–100000, or empty")
                                    if (n !== endpoint.rate_limit_per_min) updateEndpoint({ rate_limit_per_min: n }, n ? `Limited to ${n}/min` : "Rate limit removed")
                                }}
                            />
                        </div>
                    </section>
                </aside>

                {/* Right: tabs */}
                <Tabs value={tab} onValueChange={setTab} className="flex flex-col min-h-[600px] lg:min-h-0">
                    <TabsList className="h-auto w-full justify-start rounded-none border-b bg-card p-0 px-3 overflow-x-auto shrink-0">
                        <TabsTrigger value="body" className={TAB}>
                            Response body {(jsonError || draft.rules.some(r => ruleProblem(r)?.includes('body'))) && <span className="ml-2 h-1.5 w-1.5 rounded-full bg-destructive" />}
                        </TabsTrigger>
                        <TabsTrigger value="logs" className={TAB}>Logs</TabsTrigger>
                        <TabsTrigger value="validation" className={TAB}>Schema validation</TabsTrigger>
                    </TabsList>

                    <TabsContent value="body" className="mt-0 flex-1 min-h-0 flex flex-col">
                        {draft.rules.length > 0 && (
                            <div className="flex items-center gap-1 px-3 h-11 border-b overflow-x-auto shrink-0">
                                <span className="text-xs text-muted-foreground mr-2 shrink-0">Editing</span>
                                {[{ id: 'default', label: 'Default', code: status }, ...draft.rules.map((r, i) => ({
                                    id: r.id, label: `Rule ${i + 1}`, code: Number(r.condition.action_status) || status,
                                }))].map(t => {
                                    const active = (editingRule ? editing : 'default') === t.id
                                    return (
                                        <button
                                            key={t.id}
                                            onClick={() => t.id === 'default' ? setEditing('default') : editRuleBody(t.id)}
                                            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs whitespace-nowrap transition-colors ${active ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                                        >
                                            <span className={`h-1.5 w-1.5 rounded-full ${statusColor(t.code)}`} />
                                            {t.label}
                                            <span className="font-mono opacity-70">{t.code}</span>
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                        <div className="flex-1 min-h-0">
                            <MonacoEditor
                                path={editingRule ? `rule-${editing}.json` : 'default.json'}
                                value={editorValue}
                                onChange={v => setEditorValue(v || '')}
                                className="h-full"
                            />
                        </div>
                        <div className="h-8 border-t bg-card flex items-center justify-between gap-4 px-4 text-[11px] text-muted-foreground font-mono shrink-0">
                            <span className="truncate">
                                {editorError ?? (editingRule && !editorValue.trim()
                                    ? 'Empty: this rule returns the default body'
                                    : 'JSON')}
                            </span>
                            <button
                                onClick={() => setEditorValue(JSON.stringify(JSON.parse(editorValue), null, 2))}
                                disabled={!!editorError || !editorValue.trim()}
                                className="ml-auto inline-flex items-center gap-1.5 h-6 px-2 rounded text-foreground hover:bg-muted disabled:opacity-40 disabled:pointer-events-none"
                                title="Pretty print (2-space indent)"
                            >
                                <Braces className="h-3 w-3" /> Pretty print
                            </button>
                            <span className={`flex items-center gap-1.5 shrink-0 ${editorError ? 'text-destructive' : 'text-green-500'}`}>
                                {editorError ? <X className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                                {editorError ? 'Invalid JSON' : 'Valid JSON'}
                            </span>
                        </div>
                    </TabsContent>

                    <TabsContent value="logs" className="mt-0 flex-1 min-h-0 flex flex-col">
                        <RequestLogs endpointId={id} endpointPath={endpoint.path} />
                    </TabsContent>

                    <TabsContent value="validation" className="mt-0 flex-1 min-h-0 overflow-hidden p-6">
                        <SchemaValidation
                            jsonBody={parsedBody}
                            code={schemaCode}
                            onCodeChange={setSchemaCode}
                            language={schemaLanguage}
                            onLanguageChange={setSchemaLanguage}
                        />
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    )
}
