import { Logo } from '@/components/logo'

/** Centered auth screen: brand mark, compact card, optional line of links below it. */
export function AuthCard({ title, description, footer, children }: {
    title: React.ReactNode
    description?: React.ReactNode
    footer?: React.ReactNode
    children?: React.ReactNode
}) {
    return (
        <div className="min-h-screen grid place-items-center bg-background p-4">
            <div className="w-full max-w-sm">
                <div className="flex items-center justify-center gap-2.5 mb-6">
                    <Logo />
                    <span className="font-semibold tracking-tight">AntiBee</span>
                </div>
                <div className="rounded-lg border bg-card text-card-foreground shadow-sm p-6 space-y-5">
                    <div className="space-y-1.5 text-center">
                        <h1 className="text-lg font-semibold">{title}</h1>
                        {description && <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>}
                    </div>
                    {children}
                </div>
                {footer && <p className="mt-5 text-center text-xs text-muted-foreground">{footer}</p>}
            </div>
        </div>
    )
}

/** "or" divider between OAuth buttons and the email form. */
export function OrDivider() {
    return (
        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
        </div>
    )
}

/** Inline form error. */
export function FormError({ children }: { children: React.ReactNode }) {
    return <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{children}</p>
}
