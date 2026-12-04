import { Shimmer, ShimmerRows } from '@/components/dashboard/page-shell'

// Shown instantly on sidebar navigation while the next page loads.
export default function Loading() {
    return (
        <div className="flex flex-col h-full overflow-hidden bg-background">
            <header className="flex items-center gap-3 min-h-16 px-4 md:px-6 py-3 border-b bg-card shrink-0">
                <div className="flex-1 space-y-2">
                    <Shimmer className="h-4 w-32" />
                    <Shimmer className="h-2.5 w-48 opacity-60" />
                </div>
                <Shimmer className="h-8 w-24" />
            </header>
            <div className="mx-auto w-full max-w-6xl p-4 md:p-8 space-y-6">
                <ShimmerRows />
            </div>
        </div>
    )
}
