"use client"

import { useState, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { CheckCircle2, AlertTriangle, Save, RefreshCw, Upload, Download, Columns, PanelLeft, FileJson, Network } from 'lucide-react'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { cn } from '@/lib/utils'
import { VisualJsonEditor } from '@/components/gui-editor/visual-json-editor'
import { ImportEndpointModal } from '@/components/gui-editor/import-modal'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'

// Mock initial JSON
const DEFAULT_JSON = JSON.stringify({
    "user_id": 1042,
    "username": "admin_user",
    "is_active": true,
    "attributes": {
        "role": "super_admin",
        "permissions": [
            "read",
            "write"
        ]
    }
}, null, 2)

export default function GuiEditorPage() {
    const [jsonString, setJsonString] = useState(DEFAULT_JSON)
    const [viewMode, setViewMode] = useState<'gui' | 'split' | 'json'>('split')
    const [isImportOpen, setIsImportOpen] = useState(false)

    const [targetEndpoint, setTargetEndpoint] = useState<any>(null)
    const [syncToEndpoint, setSyncToEndpoint] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const supabase = createClient()

    // Derived, not stored: parse once per change.
    const { parsedData, errorMessage } = useMemo(() => {
        try {
            return { parsedData: JSON.parse(jsonString), errorMessage: null as string | null }
        } catch (e) {
            return { parsedData: null, errorMessage: (e as Error).message }
        }
    }, [jsonString])
    const isValid = errorMessage === null

    const handleGuiChange = (newJson: any) => {
        setJsonString(JSON.stringify(newJson, null, 2))
    }

    const handleImport = (payload: string, endpoint?: any) => {
        setJsonString(JSON.stringify(JSON.parse(payload), null, 2)) // Re-format
        if (endpoint) {
            setTargetEndpoint(endpoint)
            setSyncToEndpoint(true)
            toast.success(`Imported from ${endpoint.path}`)
        } else {
            toast.success("Payload imported successfully")
        }
        setIsImportOpen(false)
    }

    const handleSave = async () => {
        if (!isValid) {
            toast.error("Cannot save invalid JSON")
            return
        }

        const jsonBody = JSON.parse(jsonString)

        if (syncToEndpoint && targetEndpoint) {
            // Save to Endpoint
            setIsSaving(true)
            try {
                // Check if response exists
                const { data: existingResponses } = await supabase
                    .from('endpoint_responses')
                    .select('id')
                    .eq('endpoint_id', targetEndpoint.id)
                    .order('created_at', { ascending: true })
                    .limit(1)

                if (existingResponses && existingResponses.length > 0) {
                    // Update existing
                    const { error } = await supabase
                        .from('endpoint_responses')
                        .update({ body: jsonBody })
                        .eq('id', existingResponses[0].id)

                    if (error) throw error
                } else {
                    // Create new
                    const { error } = await supabase
                        .from('endpoint_responses')
                        .insert({
                            endpoint_id: targetEndpoint.id,
                            status_code: 200,
                            body: jsonBody,
                            headers: { "Content-Type": "application/json" }
                        })

                    if (error) throw error
                }

                toast.success(`Updated endpoint ${targetEndpoint.path}`)
            } catch (e: any) {
                console.error(e)
                toast.error("Failed to save to endpoint: " + e.message)
            } finally {
                setIsSaving(false)
            }
        } else {
            // Download File
            const blob = new Blob([jsonString], { type: 'application/json' })
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = targetEndpoint ? `${targetEndpoint.path.replace(/\//g, '_')}_response.json` : 'payload.json'
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(url)
            toast.success("File downloaded")
        }
    }

    const VIEWS = [
        { id: 'gui', label: 'GUI', icon: PanelLeft },
        { id: 'split', label: 'Split', icon: Columns },
        { id: 'json', label: 'JSON', icon: FileJson },
    ] as const

    return (
        <PageShell
            full
            title="GUI Editor"
            description="Edit a JSON payload visually or as raw text, then download it or sync it to an endpoint."
            className="flex flex-col"
            actions={<>
                {targetEndpoint && (
                    <label htmlFor="sync-mode" className="flex items-center gap-2 h-8 px-3 rounded-md border text-xs font-medium cursor-pointer max-w-64">
                        <Switch id="sync-mode" checked={syncToEndpoint} onCheckedChange={setSyncToEndpoint} />
                        <Network className="h-3 w-3 shrink-0 text-muted-foreground" />
                        <span className="truncate">Sync to <span className="font-mono">{targetEndpoint.path}</span></span>
                    </label>
                )}
                <Button variant="outline" size="sm" onClick={() => setIsImportOpen(true)}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Import
                </Button>
                <Button size="sm" className="min-w-[7.5rem]" onClick={handleSave} disabled={!isValid || isSaving}>
                    {isSaving ? (
                        <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : syncToEndpoint && targetEndpoint ? (
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                    ) : (
                        <Save className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {isSaving ? "Saving…" : syncToEndpoint && targetEndpoint ? "Update endpoint" : "Download JSON"}
                </Button>
            </>}
        >
            {/* Toolbar */}
            <div className="flex items-center gap-1 px-3 h-11 border-b bg-card shrink-0">
                {VIEWS.map(({ id, label, icon: Icon }) => (
                    <button
                        key={id}
                        onClick={() => setViewMode(id)}
                        className={cn(
                            "inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs transition-colors",
                            viewMode === id ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                    >
                        <Icon className="h-3.5 w-3.5" /> {label}
                    </button>
                ))}
                <span className={cn("ml-auto flex items-center gap-1.5 text-[11px] font-mono", isValid ? "text-green-500" : "text-destructive")}>
                    {isValid ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                    {isValid ? "Valid JSON" : "Invalid JSON"}
                </span>
            </div>

            {/* Panels */}
            <div className="flex-1 flex min-h-0">
                {viewMode !== 'json' && (
                    <div className={cn("flex flex-col min-w-0 bg-muted/10", viewMode === 'split' ? "w-1/2 border-r" : "w-full")}>
                        <div className="h-10 flex items-center px-4 border-b shrink-0">
                            <SectionTitle>Structure</SectionTitle>
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 relative">
                            {isValid && parsedData ? (
                                <VisualJsonEditor data={parsedData} onChange={handleGuiChange} />
                            ) : (
                                <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center">
                                    <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
                                        <AlertTriangle className="h-5 w-5 text-destructive" />
                                    </div>
                                    <p className="text-sm font-medium">Visual editor unavailable</p>
                                    <p className="text-xs text-muted-foreground mt-1 max-w-[16rem]">Fix the JSON syntax errors to edit visually.</p>
                                    <Button variant="outline" size="sm" className="mt-5" onClick={() => setViewMode('json')}>
                                        Fix in JSON editor
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {viewMode !== 'gui' && (
                    <div className={cn("flex flex-col min-w-0", viewMode === 'split' ? "w-1/2" : "w-full")}>
                        <div className="h-10 flex items-center justify-between px-4 border-b shrink-0">
                            <SectionTitle>Raw JSON</SectionTitle>
                            <span className="text-[10px] text-muted-foreground font-mono">UTF-8</span>
                        </div>
                        <div className="flex-1 min-h-0">
                            <MonacoEditor
                                language="json"
                                value={jsonString}
                                onChange={(val) => setJsonString(val || "{}")}
                                className="h-full"
                            />
                        </div>
                        <div className="h-8 border-t bg-card flex items-center px-4 text-[11px] font-mono shrink-0">
                            <span className={cn("truncate", errorMessage ? "text-destructive" : "text-muted-foreground")}>
                                {errorMessage ?? 'JSON'}
                            </span>
                        </div>
                    </div>
                )}
            </div>

            <ImportEndpointModal open={isImportOpen} onOpenChange={setIsImportOpen} onImport={handleImport} />
        </PageShell>
    )
}
