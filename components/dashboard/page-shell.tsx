import { cn } from '@/lib/utils'

/**
 * Standard dashboard page: sticky top bar (same height/padding as the endpoint editor) + scrolling body.
 * `full` drops the max-width/padding for editor-style pages that manage their own layout.
 */
export function PageShell({ title, description, actions, full, className, children }: {
    title: React.ReactNode
    description?: React.ReactNode
    actions?: React.ReactNode
    full?: boolean
    className?: string
    children: React.ReactNode
}) {
    return (
        <div className="flex flex-col h-full overflow-hidden bg-background">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-3 min-h-16 px-4 md:px-6 py-3 border-b bg-card shrink-0">
                <div className="min-w-0 flex-1">
                    <h1 className="text-base font-semibold truncate">{title}</h1>
                    {description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{description}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2 ml-auto">{actions}</div>}
            </header>
            {full
                ? <div className={cn('flex-1 min-h-0', className)}>{children}</div>
                : (
                    <div className="flex-1 min-h-0 overflow-y-auto">
                        <div className={cn('mx-auto w-full max-w-6xl p-4 md:p-8 space-y-6', className)}>{children}</div>
                    </div>
                )}
        </div>
    )
}

/** Small uppercase section label, matching the endpoint editor's left panel. */
export function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
    return <h2 className={cn('text-xs font-semibold uppercase tracking-wider text-muted-foreground', className)}>{children}</h2>
}

/** Shimmer placeholder block. */
export function Shimmer({ className }: { className?: string }) {
    return <div className={cn('rounded-md bg-muted animate-pulse', className)} />
}

/** Shimmer list: stands in for a bordered list of rows while data loads. */
export function ShimmerRows({ rows = 6, className }: { rows?: number; className?: string }) {
    return (
        <div className={cn('rounded-lg border divide-y overflow-hidden', className)} aria-busy="true" aria-label="Loading">
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 h-14">
                    <Shimmer className="h-5 w-12" />
                    <div className="flex-1 space-y-2">
                        <Shimmer className="h-3 w-1/3" />
                        <Shimmer className="h-2.5 w-1/2 opacity-60" />
                    </div>
                    <Shimmer className="h-3 w-16" />
                </div>
            ))}
        </div>
    )
}

/** Centered empty state with an icon, a line of text and an optional action. */
export function EmptyState({ icon: Icon, title, description, action }: {
    icon: React.ComponentType<{ className?: string }>
    title: string
    description?: string
    action?: React.ReactNode
}) {
    return (
        <div className="flex flex-col items-center justify-center text-center rounded-lg border border-dashed py-16 px-6">
            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mb-4">
                <Icon className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium">{title}</p>
            {description && <p className="text-xs text-muted-foreground mt-1 max-w-sm">{description}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    )
}
