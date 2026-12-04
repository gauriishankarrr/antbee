"use client"

import { useState } from 'react'
import { ChevronRight, Copy, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
type Path = (string | number)[]
type Kind = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array'
type Container = Json[] | { [key: string]: Json }

const KINDS: Kind[] = ['string', 'number', 'boolean', 'null', 'object', 'array']
const KIND_STYLE: Record<Kind, string> = {
    string: 'text-emerald-600 dark:text-emerald-400',
    number: 'text-blue-600 dark:text-blue-400',
    boolean: 'text-amber-600 dark:text-amber-400',
    null: 'text-muted-foreground',
    object: 'text-violet-600 dark:text-violet-400',
    array: 'text-orange-600 dark:text-orange-400',
}
const KIND_LABEL: Record<Kind, string> = { string: 'abc', number: '123', boolean: 'bool', null: 'null', object: '{ }', array: '[ ]' }

const kindOf = (v: Json): Kind => (v === null ? 'null' : Array.isArray(v) ? 'array' : (typeof v as Kind))
const isContainer = (v: Json): v is Container => v !== null && typeof v === 'object'

// --- Immutable helpers ---

const getIn = (obj: Json, path: Path): Json => path.reduce<Json>((o, k) => (o as Record<string, Json>)[k as string], obj)

const setIn = (obj: Json, path: Path, value: Json): Json => {
    if (path.length === 0) return value
    const [head, ...tail] = path
    const copy = (Array.isArray(obj) ? [...obj] : { ...(obj as object) }) as Record<string | number, Json>
    copy[head] = setIn(copy[head], tail, value)
    return copy as Json
}

const deleteIn = (obj: Json, path: Path): Json => {
    const parentPath = path.slice(0, -1)
    const key = path[path.length - 1]
    const parent = getIn(obj, parentPath)
    const next = Array.isArray(parent)
        ? parent.filter((_, i) => i !== key)
        : Object.fromEntries(Object.entries(parent as object).filter(([k]) => k !== key))
    return setIn(obj, parentPath, next)
}

/** Renames the last key of `path`, keeping its position among siblings. */
const renameIn = (obj: Json, path: Path, newKey: string): Json => {
    const parentPath = path.slice(0, -1)
    const oldKey = path[path.length - 1]
    const parent = getIn(obj, parentPath) as Record<string, Json>
    return setIn(obj, parentPath, Object.fromEntries(Object.entries(parent).map(([k, v]) => [k === oldKey ? newKey : k, v])))
}

const freeKey = (parent: Record<string, Json>, base: string) => {
    let key = base
    for (let n = 1; key in parent; n++) key = `${base}_${n}`
    return key
}

/** Inserts `value` right after `path` (array: next index; object: next key). */
const insertAfter = (obj: Json, path: Path, value: Json, baseKey: string): Json => {
    const parentPath = path.slice(0, -1)
    const at = path[path.length - 1]
    const parent = getIn(obj, parentPath)
    if (Array.isArray(parent)) return setIn(obj, parentPath, [...parent.slice(0, (at as number) + 1), value, ...parent.slice((at as number) + 1)])
    const entries = Object.entries(parent as Record<string, Json>)
    const i = entries.findIndex(([k]) => k === at)
    entries.splice(i + 1, 0, [freeKey(parent as Record<string, Json>, baseKey), value])
    return setIn(obj, parentPath, Object.fromEntries(entries))
}

/** Converts a value to another kind, keeping what can be kept. */
const convert = (v: Json, to: Kind): Json => {
    switch (to) {
        case 'string': return v === null ? '' : isContainer(v) ? JSON.stringify(v) : String(v)
        case 'number': { const n = Number(v); return Number.isFinite(n) ? n : 0 }
        case 'boolean': return v === 'true' ? true : v === 'false' ? false : !!v && !isContainer(v)
        case 'null': return null
        case 'object': return Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [String(i), x])) : isContainer(v) ? v : {}
        case 'array': return Array.isArray(v) ? v : isContainer(v) ? Object.values(v) : v === null || v === '' ? [] : [v]
    }
}

const EMPTY: Record<Kind, Json> = { string: '', number: 0, boolean: false, null: null, object: {}, array: [] }

// --- Component ---

type Ops = {
    update: (path: Path, value: Json) => void
    remove: (path: Path) => void
    rename: (path: Path, key: string) => boolean
    add: (path: Path, kind: Kind) => void
    duplicate: (path: Path) => void
}

/**
 * Tree editor for a JSON value. `expandKey` remounts the tree so every node starts open (`expanded`) or closed.
 */
export function VisualJsonEditor({ data, onChange, expanded = true, expandKey = 0 }: {
    data: Json
    onChange: (next: Json) => void
    expanded?: boolean
    expandKey?: number
}) {
    const ops: Ops = {
        update: (path, value) => onChange(setIn(data, path, value)),
        remove: path => onChange(deleteIn(data, path)),
        rename: (path, key) => {
            const parent = getIn(data, path.slice(0, -1)) as Record<string, Json>
            if (key === path[path.length - 1]) return true
            if (!key) { toast.error('Key cannot be empty', { id: 'json-key' }); return false }
            if (Object.hasOwn(parent, key)) { toast.error(`"${key}" already exists here`, { id: 'json-key' }); return false }
            onChange(renameIn(data, path, key))
            return true
        },
        add: (path, kind) => {
            const target = getIn(data, path)
            onChange(setIn(data, path, Array.isArray(target)
                ? [...target, EMPTY[kind]]
                : { ...(target as object), [freeKey(target as Record<string, Json>, 'new_field')]: EMPTY[kind] }))
        },
        duplicate: path => {
            const key = path[path.length - 1]
            onChange(insertAfter(data, path, structuredClone(getIn(data, path)), `${key}_copy`))
        },
    }

    return (
        <div className="font-mono text-[13px]" key={expandKey}>
            <Node value={data} name="root" path={[]} ops={ops} defaultOpen={expanded} />
        </div>
    )
}

function Node({ name, value, path, ops, defaultOpen }: { name: string | number; value: Json; path: Path; ops: Ops; defaultOpen: boolean }) {
    const [open, setOpen] = useState(defaultOpen || path.length === 0)
    const kind = kindOf(value)
    const container = isContainer(value)
    const isRoot = path.length === 0
    const count = container ? Object.keys(value).length : 0

    return (
        <div>
            <div className="group flex items-center gap-1.5 h-8 pr-1 rounded-md hover:bg-muted/60 focus-within:bg-muted/60">
                {container ? (
                    <button
                        onClick={() => setOpen(!open)}
                        className="h-5 w-5 shrink-0 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={open ? 'Collapse' : 'Expand'}
                        aria-expanded={open}
                    >
                        <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} />
                    </button>
                ) : <span className="w-5 shrink-0" />}

                {isRoot ? (
                    <span className="text-xs font-sans font-medium text-muted-foreground px-1">Root</span>
                ) : typeof name === 'number' ? (
                    <span className="text-xs text-muted-foreground tabular-nums px-1 min-w-6">{name}</span>
                ) : (
                    <KeyInput key={name} name={name} onCommit={k => ops.rename(path, k)} />
                )}

                <TypePicker kind={kind} onPick={k => ops.update(path, convert(value, k))} />

                <div className="flex-1 min-w-0">
                    {container ? (
                        <button onClick={() => setOpen(!open)} className="text-xs text-muted-foreground hover:text-foreground">
                            {count} {kind === 'array' ? (count === 1 ? 'item' : 'items') : (count === 1 ? 'key' : 'keys')}
                        </button>
                    ) : kind === 'boolean' ? (
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                            <Switch checked={value as boolean} onCheckedChange={v => ops.update(path, v)} className="scale-75 origin-left" />
                            <span className={KIND_STYLE.boolean}>{String(value)}</span>
                        </label>
                    ) : kind === 'null' ? (
                        <span className="text-xs text-muted-foreground italic">null</span>
                    ) : (
                        <input
                            aria-label={`Value of ${name}`}
                            type={kind === 'number' ? 'number' : 'text'}
                            value={value as string | number}
                            onChange={e => ops.update(path, kind === 'number' ? (e.target.value === '' ? 0 : Number(e.target.value)) : e.target.value)}
                            className={cn('h-7 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] outline-none hover:border-border focus:border-ring focus:bg-background', KIND_STYLE[kind])}
                        />
                    )}
                </div>

                {!isRoot && (
                    <div className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                        <button onClick={() => ops.duplicate(path)} className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Duplicate" title="Duplicate">
                            <Copy className="h-3 w-3" />
                        </button>
                        <button onClick={() => ops.remove(path)} className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Delete" title="Delete">
                            <Trash2 className="h-3 w-3" />
                        </button>
                    </div>
                )}
            </div>

            {container && open && (
                <div className="ml-[9px] pl-3 border-l">
                    {Object.entries(value).map(([key, child], i) => (
                        <Node
                            key={i} // index: stable across renames (order is kept), so focus survives
                            name={Array.isArray(value) ? i : key}
                            value={child}
                            path={[...path, Array.isArray(value) ? i : key]}
                            ops={ops}
                            defaultOpen={defaultOpen}
                        />
                    ))}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <button className="flex items-center gap-1.5 h-7 px-2 my-0.5 rounded-md font-sans text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                                <Plus className="h-3 w-3" /> {kind === 'array' ? 'Add item' : 'Add field'}
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-40">
                            <DropdownMenuLabel className="text-xs">Type</DropdownMenuLabel>
                            {KINDS.map(k => (
                                <DropdownMenuItem key={k} onClick={() => ops.add(path, k)} className="text-xs gap-2">
                                    <span className={cn('w-8 font-mono', KIND_STYLE[k])}>{KIND_LABEL[k]}</span>{k}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            )}
        </div>
    )
}

/** Key name: edits locally, renames on Enter/blur so half-typed names never collide. Esc reverts. */
function KeyInput({ name, onCommit }: { name: string; onCommit: (key: string) => boolean }) {
    const [draft, setDraft] = useState(name)
    const commit = () => { if (!onCommit(draft.trim())) setDraft(name) }
    return (
        <input
            aria-label="Key"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') { setDraft(name); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()) }
            }}
            size={Math.max(4, draft.length)}
            className="h-7 max-w-48 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] font-medium text-foreground outline-none hover:border-border focus:border-ring focus:bg-background"
        />
    )
}

function TypePicker({ kind, onPick }: { kind: Kind; onPick: (k: Kind) => void }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    className={cn('h-5 min-w-9 shrink-0 rounded px-1 text-[10px] font-semibold bg-muted/70 hover:bg-muted', KIND_STYLE[kind])}
                    title={`Type: ${kind} (click to change)`}
                    aria-label={`Type ${kind}, change type`}
                >
                    {KIND_LABEL[kind]}
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-40">
                <DropdownMenuLabel className="text-xs">Change type</DropdownMenuLabel>
                {KINDS.map(k => (
                    <DropdownMenuItem key={k} onClick={() => onPick(k)} className={cn('text-xs gap-2', k === kind && 'bg-muted')}>
                        <span className={cn('w-8 font-mono', KIND_STYLE[k])}>{KIND_LABEL[k]}</span>{k}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
