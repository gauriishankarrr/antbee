'use client'

import { VolumeChart } from '@/components/dashboard/volume-chart'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createClient } from '@/lib/supabase/client'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'


// ponytail: time ranges are capped at MAX_ROWS and aggregated in the browser; move to a SQL aggregate if traffic outgrows it
const MAX_ROWS = 1000
const RANGES: { value: string, label: string, hours?: number, count?: number }[] = [
    { value: '1h', label: 'Last hour', hours: 1 },
    { value: '3h', label: 'Last 3 hours', hours: 3 },
    { value: '10', label: 'Last 10 requests', count: 10 },
    { value: '20', label: 'Last 20 requests', count: 20 },
    { value: '50', label: 'Last 50 requests', count: 50 },
    { value: '100', label: 'Last 100 requests', count: 100 },
]
const METHODS = ['ALL', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH']
const STATUS_CLASSES = [
    { label: '2xx Success', test: (c: number) => c < 300, color: 'bg-green-500' },
    { label: '3xx Redirect', test: (c: number) => c >= 300 && c < 400, color: 'bg-blue-500' },
    { label: '4xx Client error', test: (c: number) => c >= 400 && c < 500, color: 'bg-red-500' },
    { label: '5xx Server error', test: (c: number) => c >= 500, color: 'bg-yellow-500' },
]

export default function AnalyticsPage() {
    const [filterMethod, setFilterMethod] = useState('ALL')
    const [rangeValue, setRangeValue] = useState('100')
    const range = RANGES.find(r => r.value === rangeValue)!

    const supabase = createClient()

    const { data, isLoading: loading } = useQuery({
        queryKey: ['analytics', filterMethod, rangeValue],
        queryFn: async () => {
            let query = supabase
                .from('request_logs')
                .select('id, status_code, duration_ms, created_at, method, body, query_params')
                .order('created_at', { ascending: false })
                .limit(range.count ?? MAX_ROWS)

            if (range.hours) {
                query = query.gte('created_at', new Date(Date.now() - range.hours * 3_600_000).toISOString())
            }

            if (filterMethod !== 'ALL') {
                query = query.eq('method', filterMethod)
            }

            const { data: logs, error } = await query
            if (error) throw error

            const safeLogs = logs || []
            const total = safeLogs.length
            const errors = safeLogs.filter(l => l.status_code >= 400).length
            const latencies = safeLogs.map(l => Number(l.duration_ms) || 0).sort((a, b) => a - b)
            const totalLatency = latencies.reduce((a, b) => a + b, 0)

            // Chart Data
            const chart = [...safeLogs].reverse().map((l) => ({
                time: new Date(l.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                requests: Number(l.duration_ms) || 0
            }))

            return {
                stats: {
                    totalRequests: total,
                    errorRate: total === 0 ? 0 : parseFloat(((errors / total) * 100).toFixed(2)),
                    avgLatency: total === 0 ? 0 : Math.round(totalLatency / total),
                    p95Latency: total === 0 ? 0 : latencies[Math.min(total - 1, Math.floor(total * 0.95))],
                },
                statusMix: STATUS_CLASSES.map(c => {
                    const n = safeLogs.filter(l => c.test(l.status_code)).length
                    return { ...c, n, pct: total === 0 ? 0 : (n / total) * 100 }
                }),
                logs: safeLogs,
                chartData: chart
            }
        }
    })

    const stats = data?.stats || { totalRequests: 0, errorRate: 0, avgLatency: 0, p95Latency: 0 }
    const recentLogs = data?.logs || []
    const chartData = data?.chartData || []

    const exportCSV = () => {
        if (recentLogs.length === 0) return

        const headers = ["ID", "Method", "Status", "Latency (ms)", "Created At", "Query", "Body"]
        const csvContent = [
            headers.join(","),
            ...recentLogs.map(log => [
                log.id || '',
                log.method,
                log.status_code,
                log.duration_ms,
                log.created_at,
                `"${JSON.stringify(log.query_params || {}).replace(/"/g, '""')}"`,
                `"${JSON.stringify(log.body || {}).replace(/"/g, '""')}"`
            ].join(","))
        ].join("\n")

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
        const link = document.createElement("a")
        const url = URL.createObjectURL(blob)
        link.setAttribute("href", url)
        link.setAttribute("download", `analytics_export_${new Date().toISOString()}.csv`)
        link.style.visibility = 'hidden'
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
    }

    const tiles = [
        { label: 'Requests', value: stats.totalRequests.toLocaleString() },
        { label: 'Avg. latency', value: `${stats.avgLatency} ms` },
        { label: 'p95 latency', value: `${stats.p95Latency} ms` },
        { label: 'Error rate', value: `${stats.errorRate}%`, bad: stats.errorRate > 0 },
    ]

    return (
        <PageShell
            title="Analytics"
            description="Latency and status codes for recent mock traffic."
            actions={<>
                <Select value={filterMethod} onValueChange={setFilterMethod}>
                    <SelectTrigger aria-label="Method" className="h-8 w-[130px] text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {METHODS.map(m => <SelectItem key={m} value={m} className="text-xs">{m === 'ALL' ? 'All methods' : m}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={rangeValue} onValueChange={setRangeValue}>
                    <SelectTrigger aria-label="Time range" className="h-8 w-[160px] text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {RANGES.map(r => <SelectItem key={r.value} value={r.value} className="text-xs">{r.label}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Button size="sm" variant="outline" onClick={exportCSV} disabled={recentLogs.length === 0}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
                </Button>
            </>}
        >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-lg border bg-border overflow-hidden">
                {tiles.map(t => (
                    <div key={t.label} className="bg-card p-5">
                        <p className="text-xs text-muted-foreground">{t.label}</p>
                        {loading
                            ? <div className="mt-2 h-7 w-20 rounded bg-muted animate-pulse" />
                            : <p className={`mt-1 text-2xl font-semibold tabular-nums ${t.bad ? 'text-destructive' : ''}`}>{t.value}</p>}
                    </div>
                ))}
            </div>

            <section className="rounded-lg border bg-card p-6 space-y-4">
                <SectionTitle>Latency per request · {range.label.toLowerCase()}</SectionTitle>
                {loading
                    ? <div className="h-[280px] rounded bg-muted/50 animate-pulse" />
                    : <VolumeChart data={chartData} name="Latency" unit=" ms" />}
            </section>

            <section className="rounded-lg border bg-card p-6 space-y-5">
                <SectionTitle>Status codes</SectionTitle>
                <div className="flex h-2 w-full rounded-full overflow-hidden bg-muted">
                    {data?.statusMix.map(c => <div key={c.label} className={c.color} style={{ width: `${c.pct}%` }} />)}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {STATUS_CLASSES.map((c, i) => {
                        const m = data?.statusMix[i]
                        return (
                            <div key={c.label} className="space-y-1">
                                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <span className={`h-2 w-2 rounded-full ${c.color}`} />{c.label}
                                </p>
                                <p className="text-sm font-medium tabular-nums">
                                    {m?.n ?? 0} <span className="text-muted-foreground font-normal">· {(m?.pct ?? 0).toFixed(1)}%</span>
                                </p>
                            </div>
                        )
                    })}
                </div>
            </section>
        </PageShell>
    )
}
