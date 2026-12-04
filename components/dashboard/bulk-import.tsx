"use client"

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Download, FileUp, Loader2, Sparkles, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ensureTeamId } from '@/lib/team'
import { exportEndpoints, importEndpoints, parseImport } from '@/lib/endpoint-io'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const EXAMPLE = `{
  "endpoints": [
    {
      "name": "List users",
      "method": "GET",
      "path": "/api/users",
      "response": { "status_code": 200, "body": [{ "id": 1, "name": "Ada" }] }
    },
    {
      "method": "POST",
      "path": "/api/users",
      "response": { "status_code": 201, "body": { "id": 2 }, "delay_ms": 300 }
    }
  ]
}`

// Prompt users paste into ChatGPT/Claude/etc. with their own JSON files attached; the reply imports as-is.
const AI_PROMPT = `Convert the attached JSON file(s) into mock API endpoints for AntiBee.

Return ONLY one JSON object, no explanation, in exactly this format:
{
  "endpoints": [
    {
      "name": "Short human-readable name",
      "method": "GET",                 // GET, POST, PUT, PATCH or DELETE
      "path": "/api/resource",         // starts with "/", no domain, no query string
      "response": {
        "status_code": 200,            // 100-599
        "headers": { "Content-Type": "application/json" },
        "body": { },                   // the JSON the endpoint returns, copied from my file
        "delay_ms": 0                  // optional, 0-30000
      },
      "rules": [                       // optional: return something else when a condition matches
        {
          "condition": {
            "type": "query",           // "query", "header" or "body"
            "key": "page",             // param name, header name, or body path like "data.user.id"
            "operator": "equals",      // "equals", "not_equals", "contains" or "exists"
            "value": "2",
            "action_status": "200",    // status to return when it matches (string)
            "action_body": "{\"page\": 2}"  // body to return when it matches, as a JSON string
          }
        }
      ]
    }
  ]
}

Guidelines:
- One endpoint per distinct API response in my files. If a file is a single response, make one endpoint and choose a sensible REST path and method from its content (e.g. a list of users -> GET /api/users).
- If a file already lists several requests/responses (e.g. a HAR, Postman or OpenAPI export), create one endpoint per method + path and use the example response as the body.
- Keep response bodies exactly as in my files; don't invent or trim data.
- Each method + path combination must be unique.
- Remove comments; the output must be valid JSON.`

/** Header buttons for the Endpoints page: Export (download JSON) and Import (paste or upload the same format). */
export function BulkImportExport({ onImported, open, onOpenChange: setOpen, text, onTextChange: setText }: {
    onImported: () => void
    /** Controlled by the Endpoints page so a dropped export file can open this dialog prefilled. */
    open: boolean
    onOpenChange: (open: boolean) => void
    text: string
    onTextChange: (text: string) => void
}) {
    const supabase = createClient()
    const [busy, setBusy] = useState(false)
    const [exporting, setExporting] = useState(false)

    const parsed = useMemo(() => {
        if (!text.trim()) return null
        try { return { items: parseImport(text) } } catch (e) { return { error: (e as Error).message } }
    }, [text])

    const pickFile = async (file: File | undefined) => {
        if (!file) return
        if (file.size > 5_000_000) return toast.error('File is larger than 5 MB.')
        setText(await file.text())
    }

    const runImport = async () => {
        if (!parsed?.items) return
        setBusy(true)
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error('Not signed in')
            const teamId = await ensureTeamId(supabase, user.id)
            const { added, skipped } = await importEndpoints(supabase, teamId, parsed.items)
            toast.success(`Imported ${added} endpoint${added === 1 ? '' : 's'}`, {
                description: skipped ? `${skipped} skipped: the same method and path already exist.` : undefined,
            })
            onImported()
            setOpen(false)
            setText('')
        } catch (e) {
            toast.error('Import failed: ' + (e as Error).message)
        } finally {
            setBusy(false)
        }
    }

    const runExport = async () => {
        setExporting(true)
        try {
            const file = await exportEndpoints(supabase)
            const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
            const a = document.createElement('a')
            a.href = url
            a.download = `endpoints-${file.exported_at.slice(0, 10)}.json`
            a.click()
            URL.revokeObjectURL(url)
            toast.success(`Exported ${file.endpoints.length} endpoints`)
        } catch (e) {
            toast.error('Export failed: ' + (e as Error).message)
        } finally {
            setExporting(false)
        }
    }

    return (
        <>
            <Button variant="outline" size="sm" onClick={runExport} disabled={exporting}>
                {exporting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />} Export
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
                <Upload className="h-3.5 w-3.5 mr-1.5" /> Import
            </Button>

            <Dialog open={open} onOpenChange={v => !busy && setOpen(v)}>
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Import endpoints</DialogTitle>
                        <DialogDescription>
                            Upload or paste JSON: an Export file, or a list of endpoints like the example. Endpoints whose method and path already exist are skipped.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex items-start gap-3 rounded-md border bg-primary/5 p-3">
                        <Sparkles className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
                        <div className="flex-1 text-xs leading-relaxed">
                            <p className="font-medium">Have raw JSON responses instead?</p>
                            <p className="text-muted-foreground mt-0.5">
                                Copy this prompt into ChatGPT, Claude or any AI assistant, attach your JSON files, and paste its reply here.
                            </p>
                        </div>
                        <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0"
                            onClick={() => navigator.clipboard.writeText(AI_PROMPT).then(() => toast.success('Prompt copied', { description: 'Paste it into your AI assistant and attach your JSON files.' }))}
                        >
                            Copy AI prompt
                        </Button>
                    </div>

                    <label
                        className="flex items-center justify-center gap-2 h-16 rounded-md border border-dashed text-sm text-muted-foreground cursor-pointer hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring"
                        onDragOver={e => { e.preventDefault(); e.stopPropagation() }}
                        onDrop={e => { e.preventDefault(); e.stopPropagation(); pickFile(e.dataTransfer.files[0]) }}
                    >
                        <FileUp className="h-4 w-4" /> Choose a .json file or drop it here
                        <input type="file" accept=".json,application/json" className="sr-only" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
                    </label>

                    <Textarea
                        aria-label="Endpoints JSON"
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder={EXAMPLE}
                        spellCheck={false}
                        className="h-64 font-mono text-xs resize-none"
                    />

                    <div className="min-h-5 text-xs">
                        {parsed?.error && <p className="text-destructive">{parsed.error}</p>}
                        {parsed?.items && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-muted-foreground mr-1">{parsed.items.length} endpoint{parsed.items.length === 1 ? '' : 's'}:</span>
                                {parsed.items.slice(0, 8).map(e => (
                                    <span key={`${e.method} ${e.path}`} className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono">
                                        <Badge variant={e.method.toLowerCase() as 'get'} className="px-1 py-0 text-[9px]">{e.method}</Badge>{e.path}
                                    </span>
                                ))}
                                {parsed.items.length > 8 && <span className="text-muted-foreground">+{parsed.items.length - 8} more</span>}
                            </div>
                        )}
                    </div>

                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setText(EXAMPLE)} className="sm:mr-auto">Use example</Button>
                        <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
                        <Button onClick={runImport} disabled={!parsed?.items || busy}>
                            {busy && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                            {busy ? 'Importing…' : `Import${parsed?.items ? ` ${parsed.items.length}` : ''}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
