"use client"

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Loader2, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShimmerRows } from '@/components/dashboard/page-shell'
import { createClient } from '@/lib/supabase/client'
import { cn, METHOD_TEXT } from '@/lib/utils'

export type PickedEndpoint = { id: string; name: string; method: string; path: string }

/** Pick an endpoint and load its default response body into the GUI editor. */
export function ImportEndpointModal({ open, onOpenChange, onImport }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onImport: (payload: string, endpoint: PickedEndpoint, stored: boolean) => void
}) {
    const supabase = createClient()
    const [search, setSearch] = useState('')
    const [selected, setSelected] = useState<PickedEndpoint | null>(null)
    const [loading, setLoading] = useState(false)

    const { data: endpoints = [], isLoading } = useQuery({
        queryKey: ['gui-editor-endpoints'],
        enabled: open,
        queryFn: async () => {
            const { data, error } = await supabase.from('endpoints').select('id, name, method, path').order('created_at', { ascending: false })
            if (error) throw error
            return data as PickedEndpoint[]
        },
    })

    const q = search.toLowerCase()
    const filtered = endpoints.filter(e => e.path.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))

    const confirm = async (ep = selected) => {
        if (!ep) return
        setLoading(true)
        try {
            const { data, error } = await supabase
                .from('endpoint_responses')
                .select('body')
                .eq('endpoint_id', ep.id)
                .order('created_at', { ascending: true })
                .limit(1)
            if (error) throw error
            const body = data?.[0]?.body
            // A plain-string body isn't editable as a tree; wrap it so it still loads.
            const payload = body == null ? {} : typeof body === 'string' ? (() => { try { return JSON.parse(body) } catch { return { message: body } } })() : body
            // stored=false: no response row yet, so the editor must offer Save instead of showing "Saved".
            onImport(JSON.stringify(payload, null, 2), ep, data?.length > 0)
        } catch (e) {
            toast.error('Could not load the response: ' + (e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg h-[min(560px,85vh)] flex flex-col p-0 gap-0 overflow-hidden">
                <div className="p-6 pb-4 space-y-4 border-b">
                    <DialogHeader>
                        <DialogTitle>Open an endpoint&apos;s response</DialogTitle>
                        <DialogDescription>Its default response body loads into the editor, and Save writes it back.</DialogDescription>
                    </DialogHeader>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input autoFocus placeholder="Search by name or path" className="h-9 pl-9 text-sm" value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2">
                    {isLoading ? (
                        <ShimmerRows rows={5} className="border-0" />
                    ) : filtered.length === 0 ? (
                        <p className="p-8 text-center text-xs text-muted-foreground">{endpoints.length ? 'No endpoints match.' : 'No endpoints yet.'}</p>
                    ) : filtered.map(e => (
                        <button
                            key={e.id}
                            onClick={() => setSelected(e)}
                            onDoubleClick={() => { setSelected(e); confirm(e) }}
                            className={cn(
                                'w-full flex items-center gap-3 px-3 h-12 rounded-md text-left transition-colors',
                                selected?.id === e.id ? 'bg-primary/10' : 'hover:bg-muted',
                            )}
                        >
                            <span className={cn('w-12 shrink-0 font-mono text-xs font-semibold', METHOD_TEXT[e.method] ?? 'text-muted-foreground')}>{e.method}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium truncate">{e.name}</span>
                                <span className="block font-mono text-xs text-muted-foreground truncate">{e.path}</span>
                            </span>
                            {selected?.id === e.id && <Check className="h-4 w-4 text-primary shrink-0" />}
                        </button>
                    ))}
                </div>

                <DialogFooter className="p-4 border-t">
                    <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={() => confirm()} disabled={!selected || loading}>
                        {loading && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />} Open response
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
