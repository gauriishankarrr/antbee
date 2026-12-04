import { RequestInspector } from '@/components/dashboard/request-inspector'
import { PageShell } from '@/components/dashboard/page-shell'

export default function RequestsPage() {
    return (
        <PageShell title="Logs" description="Live view of the last 50 requests to your mock endpoints." full>
            <RequestInspector />
        </PageShell>
    )
}
