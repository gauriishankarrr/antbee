'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { createClient } from '@/lib/supabase/client'
import { Badge } from '@/components/ui/badge'
import { RotateCw, Activity, Trash2, ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDistanceToNow } from 'date-fns'
import { Button } from '@/components/ui/button'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ShimmerRows } from '@/components/dashboard/page-shell'
import { statusColor } from '@/components/dashboard/response-rules'

type RequestLog = {
    id: string
    method: string
    path?: string
    created_at: string
    status_code: number
    duration_ms?: number
    headers: Record<string, unknown> | null
    body: unknown
    query_params: Record<string, unknown> | null
    endpoint?: { path: string }
}

const TAB = "rounded-none border-b-2 border-transparent px-3 h-11 text-xs font-medium uppercase tracking-wide data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"

const Count = ({ n }: { n: number }) => <span className="ml-1.5 rounded bg-muted px-1.5 py-px font-mono text-[10px] text-muted-foreground">{n}</span>

function KvTable({ data, empty }: { data: Record<string, unknown> | null; empty: string }) {
    const entries = Object.entries(data || {})
    if (entries.length === 0) return <p className="text-xs text-muted-foreground">{empty}</p>
    return (
        <div className="rounded-md border divide-y overflow-hidden">
            {entries.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[minmax(8rem,1fr)_2fr] text-xs font-mono">
                    <div className="px-3 py-2 text-muted-foreground border-r truncate" title={k}>{k}</div>
                    <div className="px-3 py-2 break-all">{typeof v === 'string' ? v : JSON.stringify(v)}</div>
                </div>
            ))}
        </div>
    )
}

export function RequestInspector() {
    const [selectedLog, setSelectedLog] = useState<RequestLog | null>(null)
    const [detailTab, setDetailTab] = useState('headers')
    const [confirmClear, setConfirmClear] = useState(false)
    const supabase = createClient()
    const queryClient = useQueryClient()

    const clearLogs = async () => {
        // RLS limits the delete to logs of the user's own teams' endpoints.
        // PostgREST refuses an unfiltered delete, so filter on a condition every row matches.
        const { error, count } = await supabase
            .from('request_logs')
            .delete({ count: 'exact' })
            .not('id', 'is', null)
        setConfirmClear(false)
        if (error) {
            toast.error('Failed to clear logs: ' + error.message)
            return
        }
        if (!count && logs.length > 0) {
            toast.error('No logs were deleted. Check the "Team delete logs" policy on request_logs.')
            return
        }
        setSelectedLog(null)
        toast.success(`Cleared ${count ?? 0} logs`)
        queryClient.invalidateQueries({ queryKey: ['request_logs'] })
        queryClient.invalidateQueries({ queryKey: ['analytics'] })
        queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    }

    const { data: logs = [], error, refetch: fetchLogs, isFetching, isLoading } = useQuery({
        queryKey: ['request_logs'],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('request_logs')
                .select('*, endpoint:endpoints(path)')
                .order('created_at', { ascending: false })
                .limit(50)

            if (error) throw error

            return data.map((log: RequestLog) => ({
                ...log,
                path: log.endpoint?.path || 'Unknown'
            })) as RequestLog[]
        },
        refetchInterval: 2000 // Poll every 2s for "live" feel
    })

    const errorMsg = error ? (error as Error).message : null

    return (
        <div className="flex h-full min-h-0">
            {/* List */}
            <div className={cn("w-full md:w-96 md:border-r flex-col min-h-0 bg-muted/10", selectedLog ? "hidden md:flex" : "flex")}>
                <div className="flex items-center justify-between h-11 px-4 border-b bg-card shrink-0">
                    <div className="flex items-center gap-2">
                        <span className={cn("h-2 w-2 rounded-full", errorMsg ? "bg-red-500" : "bg-green-500 animate-pulse")} />
                        <span className="text-xs font-medium">{errorMsg ? 'Disconnected' : 'Live'}</span>
                        <span className="text-xs text-muted-foreground">· {logs.length}</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => fetchLogs()} title="Refresh" aria-label="Refresh">
                            <RotateCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => setConfirmClear(true)} disabled={logs.length === 0} title="Clear all logs" aria-label="Clear all logs">
                            <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                    </div>
                </div>

                {errorMsg && (
                    <div className="bg-destructive/10 border-b border-destructive/20 px-4 py-2 text-xs text-destructive">{errorMsg}</div>
                )}

                <div className="flex-1 overflow-y-auto">
                    {isLoading ? (
                        <ShimmerRows rows={8} className="border-0 rounded-none" />
                    ) : logs.length === 0 ? (
                        <div className="p-8 text-center">
                            <p className="text-sm font-medium">Waiting for requests</p>
                            <p className="text-xs text-muted-foreground mt-1">Call any mock URL and it appears here within a couple of seconds.</p>
                        </div>
                    ) : (
                        logs.map((log) => (
                            <button
                                key={log.id}
                                className={cn(
                                    "w-full text-left flex items-center gap-3 px-4 py-3 border-b transition-colors",
                                    selectedLog?.id === log.id ? "bg-primary/10" : "hover:bg-muted/60"
                                )}
                                onClick={() => setSelectedLog(log)}
                            >
                                <Badge variant={log.method.toLowerCase() as 'get'} className="uppercase px-1.5 py-0 text-[10px] w-14 justify-center shrink-0">{log.method}</Badge>
                                <div className="min-w-0 flex-1">
                                    <p className={cn("font-mono text-xs truncate", selectedLog?.id === log.id && "text-primary font-medium")}>{log.path}</p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">{formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}</p>
                                </div>
                                <span className="flex items-center gap-1.5 font-mono text-xs shrink-0">
                                    <span className={`h-1.5 w-1.5 rounded-full ${statusColor(log.status_code)}`} />{log.status_code}
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </div>

            {/* Details */}
            <div className={cn("flex-1 flex-col min-h-0 min-w-0", selectedLog ? "flex" : "hidden md:flex")}>
                {selectedLog ? (
                    <>
                        <div className="flex items-center gap-3 min-h-11 px-4 md:px-6 py-2 border-b bg-card shrink-0">
                            <Button variant="ghost" size="icon" className="h-7 w-7 -ml-1 md:hidden" onClick={() => setSelectedLog(null)} aria-label="Back to list">
                                <ArrowLeft className="h-4 w-4" />
                            </Button>
                            <Badge variant={selectedLog.method.toLowerCase() as 'get'} className="uppercase px-1.5 py-0 text-[10px]">{selectedLog.method}</Badge>
                            <span className="font-mono text-sm truncate flex-1 min-w-0">{selectedLog.path}</span>
                            <span className="flex items-center gap-1.5 font-mono text-sm font-medium shrink-0">
                                <span className={`h-2 w-2 rounded-full ${statusColor(selectedLog.status_code)}`} />{selectedLog.status_code}
                            </span>
                        </div>

                        <dl className="flex flex-wrap gap-x-8 gap-y-2 px-4 md:px-6 py-3 border-b text-xs shrink-0">
                            <div><dt className="text-muted-foreground">Time</dt><dd className="mt-0.5">{new Date(selectedLog.created_at).toLocaleString()}</dd></div>
                            {selectedLog.duration_ms != null && <div><dt className="text-muted-foreground">Duration</dt><dd className="mt-0.5 font-mono">{selectedLog.duration_ms} ms</dd></div>}
                            <div className="min-w-0"><dt className="text-muted-foreground">Request ID</dt><dd className="mt-0.5 font-mono truncate" title={selectedLog.id}>{selectedLog.id}</dd></div>
                        </dl>

                        <Tabs value={detailTab} onValueChange={setDetailTab} className="flex-1 min-h-0 flex flex-col">
                            <TabsList className="h-auto w-full justify-start rounded-none border-b bg-card p-0 px-3 overflow-x-auto shrink-0">
                                <TabsTrigger value="headers" className={TAB}>Headers <Count n={Object.keys(selectedLog.headers || {}).length} /></TabsTrigger>
                                <TabsTrigger value="query" className={TAB}>Query <Count n={Object.keys(selectedLog.query_params || {}).length} /></TabsTrigger>
                                <TabsTrigger value="body" className={TAB}>Body {selectedLog.body ? null : <Count n={0} />}</TabsTrigger>
                            </TabsList>
                            <TabsContent value="headers" className="mt-0 flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
                                <KvTable data={selectedLog.headers} empty="No headers" />
                            </TabsContent>
                            <TabsContent value="query" className="mt-0 flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
                                <KvTable data={selectedLog.query_params} empty="No query parameters" />
                            </TabsContent>
                            <TabsContent value="body" className="mt-0 flex-1 min-h-0">
                                {selectedLog.body
                                    ? <MonacoEditor path={`log-${selectedLog.id}.json`} value={JSON.stringify(selectedLog.body, null, 2)} readOnly className="h-full" />
                                    : <p className="p-6 text-xs text-muted-foreground">No body</p>}
                            </TabsContent>
                        </Tabs>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3">
                        <Activity className="w-10 h-10 opacity-20" />
                        <p className="text-sm">Select a request to see its details</p>
                    </div>
                )}
            </div>
            <DeleteConfirmDialog
                open={confirmClear}
                onOpenChange={setConfirmClear}
                onConfirm={clearLogs}
                title="Clear all request logs"
                description="This permanently deletes every request log for your team's endpoints and resets analytics. This cannot be undone."
                confirmText="Clear logs"
            />
        </div>
    )
}
