'use client'

import { Button } from '@/components/ui/button'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Mail, ArrowRight } from 'lucide-react'

export default function DesignPage() {
    return (
        <PageShell title="Design system" description="Verify theming and component states.">
            <div className="rounded-lg border bg-card divide-y">
                <section className="p-6 space-y-4">
                    <SectionTitle>Button variants</SectionTitle>
                    <div className="flex flex-wrap gap-3 items-center">
                        <Button>Default (Primary)</Button>
                        <Button variant="secondary">Secondary</Button>
                        <Button variant="destructive">Destructive</Button>
                        <Button variant="outline">Outline</Button>
                        <Button variant="ghost">Ghost</Button>
                        <Button variant="link">Link</Button>
                    </div>
                </section>

                <section className="p-6 space-y-4">
                    <SectionTitle>Button sizes</SectionTitle>
                    <div className="flex flex-wrap gap-3 items-center">
                        <Button size="sm">Small</Button>
                        <Button size="default">Default</Button>
                        <Button size="lg">Large</Button>
                        <Button size="icon" aria-label="Next"><ArrowRight className="h-4 w-4" /></Button>
                    </div>
                </section>

                <section className="p-6 space-y-4">
                    <SectionTitle>Button states</SectionTitle>
                    <div className="flex flex-wrap gap-3 items-center">
                        <Button disabled>Disabled</Button>
                        <Button isLoading>Loading</Button>
                        <Button><Mail className="mr-2 h-4 w-4" /> With icon</Button>
                    </div>
                </section>

                <section className="p-6 space-y-4">
                    <SectionTitle>Inputs</SectionTitle>
                    <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
                        <div className="space-y-2">
                            <Label className="text-xs font-medium" htmlFor="ds-default">Default input</Label>
                            <Input id="ds-default" placeholder="Enter text…" />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-xs font-medium" htmlFor="ds-disabled">Disabled input</Label>
                            <Input id="ds-disabled" disabled placeholder="Cannot type here" />
                        </div>
                    </div>
                </section>

                <section className="p-6 space-y-4">
                    <SectionTitle>Badges</SectionTitle>
                    <div className="flex flex-wrap gap-2">
                        <Badge>Default</Badge>
                        <Badge variant="secondary">Secondary</Badge>
                        <Badge variant="outline">Outline</Badge>
                        <Badge variant="destructive">Destructive</Badge>
                        {(['get', 'post', 'put', 'patch', 'delete'] as const).map(m => (
                            <Badge key={m} variant={m} className="uppercase">{m}</Badge>
                        ))}
                    </div>
                </section>

                <section className="p-6 space-y-4">
                    <SectionTitle>Colors</SectionTitle>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-medium">
                        <div className="h-16 rounded-md bg-background border flex items-center justify-center">Background</div>
                        <div className="h-16 rounded-md bg-card border flex items-center justify-center">Card</div>
                        <div className="h-16 rounded-md bg-primary text-primary-foreground flex items-center justify-center">Primary</div>
                        <div className="h-16 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center">Secondary</div>
                        <div className="h-16 rounded-md bg-muted text-muted-foreground flex items-center justify-center">Muted</div>
                        <div className="h-16 rounded-md bg-accent text-accent-foreground flex items-center justify-center">Accent</div>
                        <div className="h-16 rounded-md bg-destructive text-destructive-foreground flex items-center justify-center">Destructive</div>
                    </div>
                </section>
            </div>
        </PageShell>
    )
}
