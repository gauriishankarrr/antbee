'use client'

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts"

type ChartData = {
    time: string
    requests: number
}

/** Area chart over `requests`. `name`/`unit` label the series (analytics plots latency in ms through the same key). */
export function VolumeChart({ data, name = 'Requests', unit = '', height = 280 }: { data: ChartData[]; name?: string; unit?: string; height?: number }) {
    if (!data || data.length === 0 || data.every(d => !d.requests)) {
        return (
            <div className="flex w-full items-center justify-center text-xs text-muted-foreground" style={{ height }}>
                No requests in this range yet
            </div>
        )
    }

    return (
        <ResponsiveContainer width="100%" height={height}>
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                    <linearGradient id="colorRequests" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} unit={unit} />
                <Tooltip
                    cursor={{ stroke: 'var(--border)' }}
                    contentStyle={{
                        backgroundColor: 'var(--card)',
                        borderColor: 'var(--border)',
                        borderRadius: '0.5rem',
                        fontSize: 12,
                        color: 'var(--foreground)'
                    }}
                    itemStyle={{ color: 'var(--foreground)' }}
                />
                <Area type="monotone" dataKey="requests" name={name} unit={unit} stroke="var(--primary)" strokeWidth={2} fillOpacity={1} fill="url(#colorRequests)" />
            </AreaChart>
        </ResponsiveContainer>
    )
}
