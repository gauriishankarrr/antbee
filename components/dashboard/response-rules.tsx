"use client"

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowDown, ArrowUp, Copy, CornerDownRight, FileJson, Pencil, Plus, Trash2, Workflow } from 'lucide-react'

type Source = 'query' | 'header' | 'body'
type Operator = 'equals' | 'not_equals' | 'contains' | 'exists' | 'deep_equals'

// Stored as response_rules.condition (jsonb). action_* is what the mock route returns on match.
export type RuleCondition = {
    type: Source
    key: string
    operator: Operator
    value: string
    action_status?: string
    action_body?: string
}

export type Rule = {
    id: string // "temp-…" until saved
    condition: RuleCondition
    response_id: string | null
    priority: number
}

export const STATUS_CODES: [number, string][] = [
    [200, 'OK'], [201, 'Created'], [202, 'Accepted'], [204, 'No Content'],
    [301, 'Moved Permanently'], [302, 'Found'], [304, 'Not Modified'],
    [400, 'Bad Request'], [401, 'Unauthorized'], [403, 'Forbidden'], [404, 'Not Found'],
    [409, 'Conflict'], [422, 'Unprocessable Entity'], [429, 'Too Many Requests'],
    [500, 'Internal Server Error'], [502, 'Bad Gateway'], [503, 'Service Unavailable'], [504, 'Gateway Timeout'],
]

export const statusColor = (code: number) =>
    code >= 500 ? 'bg-yellow-500' : code >= 400 ? 'bg-red-500' : code >= 300 ? 'bg-blue-500' : code >= 200 ? 'bg-green-500' : 'bg-muted-foreground'

const STATUS_GROUPS: [string, number][] = [['Success', 2], ['Redirect', 3], ['Client error', 4], ['Server error', 5]]
const DEFAULT = 'default' // Radix Select can't use "" as a value

/** Status code dropdown grouped by class. `defaultStatus` adds a "Default" option that maps to "". */
export function StatusSelect({ value, onChange, defaultStatus, className = '' }: {
    value: string
    onChange: (v: string) => void
    defaultStatus?: number
    className?: string
}) {
    const shown = Number(value || defaultStatus || 200)
    const known = STATUS_CODES.some(([c]) => String(c) === value)
    return (
        <Select value={value || DEFAULT} onValueChange={v => onChange(v === DEFAULT ? '' : v)}>
            <SelectTrigger className={`h-8 text-xs ${className}`}>
                <span className="flex items-center gap-2 min-w-0">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${statusColor(shown)}`} />
                    <span className="truncate"><SelectValue /></span>
                </span>
            </SelectTrigger>
            <SelectContent className="max-h-80">
                {defaultStatus !== undefined && (
                    <SelectItem value={DEFAULT} className="text-xs">
                        <span className="text-muted-foreground">Same as default ({defaultStatus})</span>
                    </SelectItem>
                )}
                {value && !known && <SelectItem value={value} className="text-xs font-mono">{value}</SelectItem>}
                {STATUS_GROUPS.map(([label, cls]) => (
                    <SelectGroup key={cls}>
                        <SelectLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</SelectLabel>
                        {STATUS_CODES.filter(([c]) => Math.floor(c / 100) === cls).map(([c, l]) => (
                            <SelectItem key={c} value={String(c)} className="text-xs">
                                <span className="font-mono">{c}</span> <span className="text-muted-foreground">{l}</span>
                            </SelectItem>
                        ))}
                    </SelectGroup>
                ))}
            </SelectContent>
        </Select>
    )
}

const SOURCES: Record<Source, { label: string; keyLabel: string; placeholder: string }> = {
    query: { label: 'Query param', keyLabel: 'Param', placeholder: 'user_id' },
    header: { label: 'Header', keyLabel: 'Header', placeholder: 'authorization' },
    body: { label: 'JSON body', keyLabel: 'Path', placeholder: 'data.user.id' },
}

const OPERATORS: Record<Operator, string> = {
    equals: 'equals',
    not_equals: 'does not equal',
    contains: 'contains',
    exists: 'exists',
    deep_equals: 'deep equals (JSON)',
}

export const newRule = (): Rule => ({
    id: `temp-${crypto.randomUUID()}`,
    condition: { type: 'query', key: '', operator: 'equals', value: '', action_status: '', action_body: '' },
    response_id: null,
    priority: 0,
})

/** Returns why a rule can't be saved, or null. */
export function ruleProblem(rule: Rule): string | null {
    const c = rule.condition
    if (!c.key.trim()) return `Enter the ${SOURCES[c.type].keyLabel.toLowerCase()} to check.`
    if (c.operator === 'deep_equals') {
        try { JSON.parse(c.value) } catch { return 'Deep equals needs a valid JSON value.' }
    }
    if (c.action_status && (Number(c.action_status) < 100 || Number(c.action_status) > 599)) return 'Status must be between 100 and 599.'
    if (c.action_body?.trim()) {
        try { JSON.parse(c.action_body) } catch { return 'Response body is not valid JSON.' }
    }
    if (!c.action_status && !c.action_body?.trim() && !rule.response_id) return 'Set a status or a body, otherwise this rule does nothing.'
    return null
}

function summary(c: RuleCondition) {
    const target = c.type === 'query' ? `?${c.key || '…'}` : c.type === 'header' ? `header ${c.key || '…'}` : `body.${c.key || '…'}`
    return c.operator === 'exists' ? `${target} is present` : `${target} ${OPERATORS[c.operator]} ${c.value ? `"${c.value}"` : '""'}`
}

export function ResponseRules({ rules, onChange, defaultStatus, editingId, onEditBody }: {
    rules: Rule[]
    onChange: (rules: Rule[]) => void
    defaultStatus: number
    /** Rule whose body is open in the editor. */
    editingId: string
    onEditBody: (ruleId: string) => void
}) {
    const update = (i: number, patch: Partial<RuleCondition>) =>
        onChange(rules.map((r, idx) => idx === i ? { ...r, condition: { ...r.condition, ...patch } } : r))
    const move = (i: number, dir: -1 | 1) => {
        const next = [...rules]
        ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
        onChange(next)
    }

    return (
        <div className="@container space-y-4">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rules</h2>
                    <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                        Checked top to bottom. The first match overrides the default response.
                    </p>
                </div>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => onChange([...rules, newRule()])}>
                    <Plus className="h-3 w-3 mr-1" /> Add
                </Button>
            </div>

            {rules.length === 0 && (
                <div className="rounded-lg border border-dashed p-5 text-center">
                    <Workflow className="h-6 w-6 mx-auto text-muted-foreground" />
                    <p className="text-sm font-medium mt-3">No rules yet</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                        Return a different status or body based on a query param, header or JSON body field,
                        e.g. a 404 when <code className="font-mono">?id=999</code>.
                    </p>
                    <Button size="sm" className="mt-4" onClick={() => onChange([newRule()])}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add first rule
                    </Button>
                </div>
            )}

            {rules.map((rule, i) => {
                const c = rule.condition
                const problem = ruleProblem(rule)
                const operators = (Object.keys(OPERATORS) as Operator[]).filter(o => o !== 'deep_equals' || c.type === 'body')
                return (
                    <div key={rule.id} className={`rounded-lg border bg-card shadow-sm ${problem ? 'border-destructive/50' : editingId === rule.id ? 'ring-2 ring-primary/40' : ''}`}>
                        {/* Header */}
                        <div className="flex items-center gap-2 pl-4 pr-1.5 py-1.5 border-b bg-muted/30 rounded-t-lg">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold">{i + 1}</span>
                            <span className="text-xs text-muted-foreground font-mono truncate flex-1">
                                {summary(c)} <span className="text-foreground">→ {c.action_status || (rule.response_id ? 'saved response' : defaultStatus)}</span>
                            </span>
                            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === rules.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Duplicate"
                                onClick={() => onChange([...rules.slice(0, i + 1), { ...rule, id: newRule().id, condition: { ...c } }, ...rules.slice(i + 1)])}>
                                <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 hover:text-destructive" aria-label="Delete"
                                onClick={() => onChange(rules.filter((_, idx) => idx !== i))}>
                                <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                        </div>

                        <div className="p-4 space-y-4">
                            {/* When */}
                            <div className="grid grid-cols-[2.5rem_1fr] gap-2 items-start">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground pt-2">When</span>
                                <div className="grid grid-cols-2 @xl:grid-cols-[8.5rem_1fr_9.5rem_1fr] gap-2">
                                    <Select value={c.type} onValueChange={(v: Source) =>
                                        update(i, { type: v, operator: v !== 'body' && c.operator === 'deep_equals' ? 'equals' : c.operator })}>
                                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {(Object.keys(SOURCES) as Source[]).map(s => <SelectItem key={s} value={s}>{SOURCES[s].label}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    <Input
                                        aria-label={SOURCES[c.type].keyLabel}
                                        placeholder={SOURCES[c.type].placeholder}
                                        value={c.key}
                                        onChange={e => update(i, { key: e.target.value })}
                                        className="h-8 text-xs font-mono"
                                    />
                                    <Select value={c.operator} onValueChange={(v: Operator) => update(i, { operator: v })}>
                                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {operators.map(o => <SelectItem key={o} value={o}>{OPERATORS[o]}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    {c.operator !== 'exists' ? (
                                        <Input
                                            aria-label="Value"
                                            placeholder={c.operator === 'deep_equals' ? '{"role":"admin"}' : 'value'}
                                            value={c.value}
                                            onChange={e => update(i, { value: e.target.value })}
                                            className="h-8 text-xs font-mono"
                                        />
                                    ) : <div className="hidden @xl:block" />}
                                </div>
                            </div>
                            {c.type === 'body' && (
                                <p className="text-[11px] text-muted-foreground pl-12">Use dots for nested fields. A missing field only matches “does not equal”.</p>
                            )}

                            {/* Then */}
                            <div className="grid grid-cols-[2.5rem_1fr] gap-2 items-start">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground pt-2">Then</span>
                                <div className="grid grid-cols-2 gap-2">
                                    <StatusSelect
                                        value={c.action_status ?? ''}
                                        defaultStatus={defaultStatus}
                                        onChange={v => update(i, { action_status: v })}
                                    />
                                    {/* The body is edited in the main JSON editor. */}
                                    <Button
                                        variant={editingId === rule.id ? 'secondary' : 'outline'}
                                        size="sm"
                                        className="h-8 text-xs justify-start font-normal min-w-0"
                                        onClick={() => onEditBody(rule.id)}
                                    >
                                        {c.action_body?.trim()
                                            ? <><Pencil className="h-3.5 w-3.5 mr-2 shrink-0" /><span className="truncate">Edit body</span></>
                                            : <><FileJson className="h-3.5 w-3.5 mr-2 shrink-0" /><span className="truncate text-muted-foreground">Default body · add</span></>}
                                    </Button>
                                    {c.action_body?.trim() && (
                                        <button
                                            onClick={() => onEditBody(rule.id)}
                                            className="col-span-2 text-left rounded-md border bg-muted/30 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted-foreground line-clamp-3 whitespace-pre-wrap break-all hover:bg-muted/60"
                                        >
                                            {c.action_body.trim()}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {problem && <p className="text-xs text-destructive pl-12">{problem}</p>}
                        </div>
                    </div>
                )
            })}

            {rules.length > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-dashed px-4 py-3 text-xs text-muted-foreground">
                    <CornerDownRight className="h-3.5 w-3.5" />
                    Otherwise: default response
                    <span className="inline-flex items-center gap-1.5 font-mono text-foreground">
                        <span className={`h-2 w-2 rounded-full ${statusColor(defaultStatus)}`} />{defaultStatus}
                    </span>
                    with the default body.
                </div>
            )}
        </div>
    )
}
