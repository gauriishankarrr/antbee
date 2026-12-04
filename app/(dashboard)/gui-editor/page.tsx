"use client"

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlignLeft, Check, ChevronsDownUp, ChevronsUpDown, Columns2, Copy, Download, FileJson, FolderOpen, ListTree, Loader2, Minimize2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { VisualJsonEditor, type Json } from '@/components/gui-editor/visual-json-editor'
import { ImportEndpointModal, type PickedEndpoint } from '@/components/gui-editor/import-modal'
import { createClient } from '@/lib/supabase/client'
import { cn, METHOD_TEXT } from '@/lib/utils'

const SAMPLE = JSON.stringify({
    user_id: 1042,
    username: 'admin_user',
    is_active: true,
    attributes: { role: 'super_admin', permissions: ['read', 'write'] },
}, null, 2)

const VIEWS = [
    { id: 'gui', label: 'Tree', icon: ListTree },
    { id: 'split', label: 'Split', icon: Columns2 },
    { id: 'json', label: 'JSON', icon: FileJson },
] as const

const countNodes = (v: unknown): number =>
    v !== null && typeof v === 'object' ? Object.values(v).reduce((n: number, c) => n + 1 + countNodes(c), 0) : 0

const formatBytes = (n: number) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`

export default function GuiEditorPage() {
    const supabase = createClient()
    const [text, setText] = useState(SAMPLE)
    const [view, setView] = useState<'gui' | 'split' | 'json'>('split')
    const [importOpen, setImportOpen] = useState(false)
    const [endpoint, setEndpoint] = useState<PickedEndpoint | null>(null)
    const [savedText, setSavedText] = useState<string | null>(null) // last text loaded from/saved to the endpoint
    const [saving, setSaving] = useState(false)
    const [expand, setExpand] = useState({ open: true, key: 0 })

    const parsed = useMemo(() => {
        try { return { data: JSON.parse(text) as Json, error: null } } catch (e) { return { data: null, error: (e as Error).message } }
    }, [text])
    const valid = parsed.error === null
    const dirty = endpoint !== null && text !== savedText
    const stats = valid ? `${countNodes(parsed.data)} nodes · ${formatBytes(new Blob([text]).size)}` : null

    const reformat = (indent?: number) => valid && setText(JSON.stringify(parsed.data, null, indent))

    const openEndpoint = (payload: string, ep: PickedEndpoint, stored: boolean) => {
        setText(payload)
        setSavedText(stored ? payload : null) // null = never stored, so Save is enabled
        setEndpoint(ep)
        setImportOpen(false)
        setExpand(e => ({ open: true, key: e.key + 1 }))
    }

    const saveToEndpoint = async () => {
        if (!endpoint || !valid) return
        setSaving(true)
        try {
            const { data: existing, error: findErr } = await supabase
                .from('endpoint_responses').select('id').eq('endpoint_id', endpoint.id)
                .order('created_at', { ascending: true }).limit(1)
            if (findErr) throw findErr
            const { error } = existing?.[0]
                ? await supabase.from('endpoint_responses').update({ body: parsed.data }).eq('id', existing[0].id)
                : await supabase.from('endpoint_responses').insert({ endpoint_id: endpoint.id, status_code: 200, body: parsed.data, headers: { 'Content-Type': 'application/json' } })
            if (error) throw error
            setSavedText(text)
            toast.success(`Saved to ${endpoint.method} ${endpoint.path}`)
        } catch (e) {
            toast.error('Save failed: ' + (e as Error).message)
        } finally {
            setSaving(false)
        }
    }

    const download = () => {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
        const a = document.createElement('a')
        a.href = url
        a.download = endpoint ? `${endpoint.path.replace(/^\/+/, '').replace(/\//g, '_') || 'root'}.json` : 'payload.json'
        a.click()
        URL.revokeObjectURL(url)
    }

    const loadFile = async (file: File | undefined) => {
        if (!file) return
        if (file.size > 5_000_000) return toast.error('File is larger than 5 MB.')
        setText(await file.text())
        setEndpoint(null)
        setSavedText(null)
        setExpand(e => ({ open: true, key: e.key + 1 }))
    }

    return (
        <PageShell
            full
            title="GUI Editor"
            description="Edit JSON as a tree or as text. Open an endpoint's response to edit and save it."
            className="flex flex-col"
            actions={<>
                <label className="inline-flex items-center h-8 px-3 rounded-md border text-xs font-medium cursor-pointer hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                    <Upload className="h-3.5 w-3.5 mr-1.5" /> Open file
                    <input type="file" accept=".json,application/json" className="sr-only" onChange={e => { loadFile(e.target.files?.[0]); e.target.value = '' }} />
                </label>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                    <FolderOpen className="h-3.5 w-3.5 mr-1.5" /> Open endpoint
                </Button>
                <Button variant="outline" size="sm" onClick={download} disabled={!valid}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Download
                </Button>
                {endpoint && (
                    <Button size="sm" className="min-w-[7.5rem]" onClick={saveToEndpoint} disabled={!valid || saving || !dirty}>
                        {saving ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</>
                            : dirty ? <><span className="h-1.5 w-1.5 rounded-full bg-current mr-2" />Save</>
                                : <><Check className="h-3.5 w-3.5 mr-1.5" />Saved</>}
                    </Button>
                )}
            </>}
        >
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 md:px-4 py-2 min-h-11 border-b bg-card shrink-0">
                <div className="inline-flex rounded-md bg-muted p-0.5" role="tablist" aria-label="View">
                    {VIEWS.map(({ id, label, icon: Icon }) => (
                        <button
                            key={id}
                            role="tab"
                            aria-selected={view === id}
                            onClick={() => setView(id)}
                            className={cn(
                                'inline-flex items-center gap-1.5 h-7 px-2.5 rounded text-xs font-medium transition-colors',
                                view === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Icon className="h-3.5 w-3.5" /> {label}
                        </button>
                    ))}
                </div>

                {endpoint ? (
                    <span className="inline-flex items-center gap-2 h-7 pl-2.5 pr-1 rounded-md border text-xs min-w-0 max-w-full">
                        <span className="text-muted-foreground shrink-0">Editing</span>
                        <span className={cn('font-mono font-semibold shrink-0', METHOD_TEXT[endpoint.method])}>{endpoint.method}</span>
                        <Link href={`/endpoints/${endpoint.id}`} className="font-mono truncate hover:underline">{endpoint.path}</Link>
                        <button onClick={() => { setEndpoint(null); setSavedText(null) }} className="h-5 w-5 shrink-0 flex items-center justify-center rounded hover:bg-muted text-muted-foreground" aria-label="Detach from endpoint" title="Detach from endpoint">
                            <X className="h-3 w-3" />
                        </button>
                    </span>
                ) : (
                    <span className="text-xs text-muted-foreground">Scratch document</span>
                )}

                <span className={cn('ml-auto flex items-center gap-1.5 text-[11px] font-mono', valid ? 'text-muted-foreground' : 'text-destructive')}>
                    {valid ? <Check className="h-3 w-3 text-green-500" /> : <X className="h-3 w-3" />}
                    {valid ? stats : 'Invalid JSON'}
                </span>
            </div>

            {/* Panels */}
            <div className="flex-1 flex min-h-0">
                {view !== 'json' && (
                    <section className={cn('flex flex-col min-w-0', view === 'split' ? 'w-1/2 border-r' : 'w-full')}>
                        <div className="h-10 flex items-center gap-1 px-4 border-b shrink-0">
                            <SectionTitle className="mr-auto">Tree</SectionTitle>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={!valid} onClick={() => setExpand(e => ({ open: true, key: e.key + 1 }))}>
                                <ChevronsUpDown className="h-3.5 w-3.5 mr-1" /> Expand
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={!valid} onClick={() => setExpand(e => ({ open: false, key: e.key + 1 }))}>
                                <ChevronsDownUp className="h-3.5 w-3.5 mr-1" /> Collapse
                            </Button>
                        </div>
                        <div className="flex-1 overflow-auto p-3">
                            {valid ? (
                                <VisualJsonEditor
                                    data={parsed.data as Json}
                                    onChange={next => setText(JSON.stringify(next, null, 2))}
                                    expanded={expand.open}
                                    expandKey={expand.key}
                                />
                            ) : (
                                <div className="h-full flex flex-col items-center justify-center text-center p-8">
                                    <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
                                        <X className="h-5 w-5 text-destructive" />
                                    </div>
                                    <p className="text-sm font-medium">The tree needs valid JSON</p>
                                    <p className="text-xs text-muted-foreground mt-1 max-w-xs">{parsed.error}</p>
                                    {view === 'gui' && <Button variant="outline" size="sm" className="mt-5" onClick={() => setView('split')}>Show the JSON</Button>}
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {view !== 'gui' && (
                    <section className={cn('flex flex-col min-w-0', view === 'split' ? 'w-1/2' : 'w-full')}>
                        <div className="h-10 flex items-center gap-1 px-4 border-b shrink-0">
                            <SectionTitle className="mr-auto">JSON</SectionTitle>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={!valid} onClick={() => reformat(2)} title="Pretty print (2-space indent)">
                                <AlignLeft className="h-3.5 w-3.5 mr-1" /> Format
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={!valid} onClick={() => reformat()} title="Remove whitespace">
                                <Minimize2 className="h-3.5 w-3.5 mr-1" /> Minify
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success('JSON copied'))}>
                                <Copy className="h-3.5 w-3.5 mr-1" /> Copy
                            </Button>
                        </div>
                        <div className="flex-1 min-h-0">
                            <MonacoEditor path="gui-editor.json" value={text} onChange={v => setText(v ?? '')} className="h-full" />
                        </div>
                        <div className={cn('h-8 border-t bg-card flex items-center px-4 text-[11px] font-mono shrink-0', valid ? 'text-muted-foreground' : 'text-destructive')}>
                            <span className="truncate">{parsed.error ?? 'Valid JSON'}</span>
                        </div>
                    </section>
                )}
            </div>

            <ImportEndpointModal open={importOpen} onOpenChange={setImportOpen} onImport={openEndpoint} />
        </PageShell>
    )
}
