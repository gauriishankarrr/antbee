'use client'

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { format, subHours, parseISO, startOfHour, formatDistanceToNow } from 'date-fns'
import { ArrowRight, Inbox } from 'lucide-react'
import { VolumeChart } from '@/components/dashboard/volume-chart'
import { PageShell, SectionTitle, EmptyState, ShimmerRows } from '@/components/dashboard/page-shell'
import { statusColor } from '@/components/dashboard/response-rules'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'

type Recent = { id: string; method: string; status_code: number; duration_ms: number; created_at: string; path: string }

/** Last-24h hourly buckets, oldest first. */
const hourBuckets = (logs: { created_at: string }[]) => {
    const now = new Date()
    const buckets = new Map<string, number>()
    for (let i = 23; i >= 0; i--) buckets.set(format(subHours(now, i), 'HH:00'), 0)
    const since = subHours(now, 24)
    for (const log of logs) {
        const d = parseISO(log.created_at)
        const label = format(startOfHour(d), 'HH:00')
        if (d >= since && buckets.has(label)) buckets.set(label, buckets.get(label)! + 1)
    }
    return Array.from(buckets, ([time, requests]) => ({ time, requests }))
}

export default function DashboardPage() {
    const supabase = createClient()

    const { data, isLoading } = useQuery({
        queryKey: ['dashboard'],
        queryFn: async () => {
            if ((supabase as unknown as { isMock?: boolean }).isMock) { // mock client when env vars are missing
                return {
                    stats: { activeEndpoints: 3, totalRequests: 1250, errorRate: 2.5, avgLatency: 145 },
                    chart: Array.from({ length: 24 }, (_, i) => ({ time: format(subHours(new Date(), 23 - i), 'HH:00'), requests: 10 + (i * 7) % 50 })),
                    recent: [] as Recent[],
                }
            }

            const [{ count: activeCount }, { data: logs, count: totalRequests }] = await Promise.all([
                supabase.from('endpoints').select('*', { count: 'exact', head: true }).eq('is_active', true),
                supabase
                    .from('request_logs')
                    .select('id, method, status_code, duration_ms, created_at, endpoint:endpoints(path)', { count: 'exact' })
                    .order('created_at', { ascending: false })
                    .limit(1000),
            ])

            const recentLogs = logs ?? []
            const n = recentLogs.length
            const errors = recentLogs.filter(l => l.status_code >= 400).length
            const totalDur = recentLogs.reduce((acc, l) => acc + (Number(l.duration_ms) || 0), 0)

            return {
                stats: {
                    activeEndpoints: activeCount || 0,
                    totalRequests: totalRequests || 0,
                    errorRate: n ? parseFloat(((errors / n) * 100).toFixed(1)) : 0,
                    avgLatency: n ? Math.round(totalDur / n) : 0,
                },
                chart: hourBuckets(recentLogs),
                recent: recentLogs.slice(0, 8).map(l => {
                    // Many-to-one embed: an object at runtime, typed as an array by supabase-js.
                    const ep: unknown = l.endpoint
                    const path = (Array.isArray(ep) ? ep[0] : ep) as { path?: string } | null
                    return { ...l, path: path?.path ?? 'Unknown' } as Recent
                }),
            }
        },
    })

    const s = data?.stats
    const tiles = [
        { label: 'Total requests', value: s?.totalRequests.toLocaleString(), hint: 'All time' },
        { label: 'Active endpoints', value: s?.activeEndpoints, hint: 'Live now' },
        { label: 'Error rate', value: s && `${s.errorRate}%`, hint: 'Last 1,000 requests' },
        { label: 'Avg. latency', value: s && `${s.avgLatency} ms`, hint: 'Last 1,000 requests' },
    ]

    return (
        <PageShell
            title="Dashboard"
            description="Traffic and health across your mock endpoints."
            actions={<Button size="sm" variant="outline" asChild><Link href="/analytics">Analytics <ArrowRight className="h-3.5 w-3.5 ml-1.5" /></Link></Button>}
        >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-lg border bg-border overflow-hidden">
                {tiles.map(t => (
                    <div key={t.label} className="bg-card p-5">
                        <p className="text-xs text-muted-foreground">{t.label}</p>
                        {isLoading
                            ? <div className="mt-2 h-7 w-20 rounded bg-muted animate-pulse" />
                            : <p className="mt-1 text-2xl font-semibold tabular-nums">{t.value}</p>}
                        <p className="mt-1 text-[11px] text-muted-foreground">{t.hint}</p>
                    </div>
                ))}
            </div>

            <section className="rounded-lg border bg-card p-6 space-y-4">
                <SectionTitle>Requests · last 24 hours</SectionTitle>
                {isLoading
                    ? <div className="h-[280px] rounded bg-muted/50 animate-pulse" />
                    : <VolumeChart data={data?.chart ?? []} />}
            </section>

            <section className="rounded-lg border bg-card">
                <div className="flex items-center justify-between px-6 h-12 border-b">
                    <SectionTitle>Recent requests</SectionTitle>
                    <Link href="/requests" className="text-xs text-primary hover:underline">View all logs →</Link>
                </div>
                {isLoading ? (
                    <ShimmerRows rows={5} className="border-0 rounded-none" />
                ) : !data?.recent.length ? (
                    <div className="p-6">
                        <EmptyState icon={Inbox} title="No requests yet" description="Call one of your mock URLs and it will show up here." action={<Button size="sm" asChild><Link href="/endpoints">Go to endpoints</Link></Button>} />
                    </div>
                ) : (
                    <ul className="divide-y">
                        {data.recent.map(r => (
                            <li key={r.id} className="flex items-center gap-3 px-6 h-11 text-xs">
                                <Badge variant={r.method.toLowerCase() as 'get'} className="uppercase px-1.5 py-0 text-[10px] w-14 justify-center shrink-0">{r.method}</Badge>
                                <span className="font-mono truncate flex-1 min-w-0">{r.path}</span>
                                <span className="flex items-center gap-1.5 font-mono shrink-0">
                                    <span className={`h-1.5 w-1.5 rounded-full ${statusColor(r.status_code)}`} />{r.status_code}
                                </span>
                                <span className="font-mono text-muted-foreground w-16 text-right shrink-0 hidden sm:block">{r.duration_ms} ms</span>
                                <span className="text-muted-foreground w-28 text-right shrink-0 hidden md:block">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </PageShell>
    )
}
