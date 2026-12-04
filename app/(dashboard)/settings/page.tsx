'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Copy, RefreshCw, Plus, MoreVertical, Loader2, Moon, Sun, Monitor, Check, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useTheme } from "next-themes"
import { cn } from '@/lib/utils'
import { SLUG_RE } from '@/lib/mock-url'
import { myMemberships } from '@/lib/team'
import { toast } from 'sonner'
import { PageShell, SectionTitle, ShimmerRows } from '@/components/dashboard/page-shell'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const PRIMARY_COLORS = [
    { name: 'Zinc', class: 'zinc', light: '#18181b', dark: '#fafafa' },
    { name: 'Red', class: 'red', light: '#dc2626', dark: '#ef4444' },
    { name: 'Orange', class: 'orange', light: '#ea580c', dark: '#f97316' },
    { name: 'Green', class: 'green', light: '#16a34a', dark: '#22c55e' },
    { name: 'Blue', class: 'blue', light: '#2563eb', dark: '#3b82f6' },
    { name: 'Violet', class: 'violet', light: '#7c3aed', dark: '#8b5cf6' },
]

const THEMES = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
]

const newKey = () => `pk_${crypto.randomUUID().replace(/-/g, '')}`

/** One settings row: label + help on the left, controls on the right (stacked on narrow screens). */
function Row({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="p-6 grid gap-4 md:grid-cols-[16rem_1fr] md:gap-8">
            <div>
                <h3 className="text-sm font-medium">{title}</h3>
                {description && <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{description}</p>}
            </div>
            <div className="min-w-0 space-y-3">{children}</div>
        </section>
    )
}

function CopyField({ value }: { value: string }) {
    return (
        <div className="flex items-center h-9 rounded-md border bg-muted/40 pl-3 pr-1 gap-2">
            <span className="font-mono text-xs truncate flex-1">{value}</span>
            <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                aria-label="Copy"
                onClick={() => { navigator.clipboard.writeText(value); toast.success('Copied to clipboard') }}
            >
                <Copy className="h-3.5 w-3.5" />
            </Button>
        </div>
    )
}

export default function SettingsPage() {
    const supabase = createClient()
    const { setTheme, theme } = useTheme()
    const [loading, setLoading] = useState(true)
    const [currentTeam, setCurrentTeam] = useState<any>(null)
    const [apiKeys, setApiKeys] = useState<any[]>([])
    const [members, setMembers] = useState<any[]>([])
    // ThemeProvider applies the saved color on load; this only tracks which swatch is selected.
    // The swatches render after loading, never during SSR, so reading localStorage here is safe.
    const [primaryColor, setPrimaryColor] = useState(() =>
        typeof window === 'undefined' ? 'Zinc' : localStorage.getItem('primaryColor') ?? 'Zinc')
    const [slugInput, setSlugInput] = useState('')
    const [savingSlug, setSavingSlug] = useState(false)
    const [clearing, setClearing] = useState(false)

    const applyPrimaryColor = (colorName: string) => {
        const color = PRIMARY_COLORS.find(c => c.name === colorName)
        if (!color) return

        setPrimaryColor(colorName)
        localStorage.setItem('primaryColor', colorName)

        const root = document.documentElement
        if (colorName === 'Zinc') {
            // Zinc = the globals.css defaults (black in light, white in dark): clear the inline overrides.
            root.style.removeProperty('--primary')
            root.style.removeProperty('--primary-foreground')
            root.style.removeProperty('--ring')
        } else {
            root.style.setProperty('--primary', color.light)
            root.style.setProperty('--primary-foreground', '#ffffff')
            root.style.setProperty('--ring', color.light)
        }
    }

    useEffect(() => {
        async function loadData() {
            // Only this user's memberships (RLS also returns teammates' rows), oldest first.
            const { data: { user } } = await supabase.auth.getUser()
            const { data: teamMembers } = user ? await myMemberships(supabase, user.id) : { data: null }

            const active = teamMembers?.[0] ? { ...(teamMembers[0] as any).teams, role: teamMembers[0].role } : null
            if (active) {
                setCurrentTeam(active)
                setSlugInput(active.slug ?? '')
                const [{ data: keys }, { data: mems }] = await Promise.all([
                    supabase.from('api_keys').select('*').eq('team_id', active.id),
                    supabase.from('team_members').select('*, teams(*)').eq('team_id', active.id),
                ])
                setApiKeys(keys || [])
                setMembers(mems || [])
            }
            setLoading(false)
        }
        loadData()
    }, [])

    const createApiKey = async () => {
        if (!currentTeam) return
        const { data, error } = await supabase.from('api_keys').insert({ team_id: currentTeam.id, key: newKey() }).select().single()
        if (error) return toast.error('Could not create key: ' + error.message)
        setApiKeys([...apiKeys, data])
        toast.success('API key created')
    }

    const rotateApiKey = async (id: string) => {
        if (!confirm('Rotate this key? Clients using the old key will get 401 until updated.')) return
        const { data, error } = await supabase.from('api_keys').update({ key: newKey() }).eq('id', id).select().single()
        if (error) return toast.error('Could not rotate key: ' + error.message)
        setApiKeys(apiKeys.map(k => k.id === id ? data : k))
        toast.success('Key rotated')
    }

    const saveSlug = async () => {
        if (!currentTeam) return
        setSavingSlug(true)
        const slug = slugInput
        const { error } = await supabase.from('teams').update({ slug }).eq('id', currentTeam.id).select('id').single()
        setSavingSlug(false)
        if (error) {
            toast.error(error.code === '23505' ? `"${slug}" is already taken` : 'Could not save: ' + error.message)
            return
        }
        setCurrentTeam({ ...currentTeam, slug })
        toast.success(`Mock URLs now use /api/mock/${slug}/…`)
    }

    const clearLogs = async () => {
        if (!confirm("Are you sure? This will delete ALL request logs.")) return
        setClearing(true)
        // Matches every row the user may delete (RLS limits it to their teams).
        const { error } = await supabase.from('request_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000')
        setClearing(false)
        if (error) toast.error('Could not clear logs: ' + error.message)
        else toast.success('Logs cleared')
    }

    if (loading) {
        return (
            <PageShell title="Settings" description="Team, API keys and preferences">
                <ShimmerRows rows={3} /><ShimmerRows rows={2} />
            </PageShell>
        )
    }

    const slugValid = SLUG_RE.test(slugInput)

    return (
        <PageShell title="Settings" description="Team, API keys and preferences" className="max-w-4xl space-y-8">
            {currentTeam ? (
                <>
                    <div className="space-y-3">
                        <SectionTitle>Team</SectionTitle>
                        <div className="rounded-lg border bg-card divide-y">
                            <Row
                                title="Team URL name"
                                description="Replaces the team ID in mock URLs. Must be unique across AntBee."
                            >
                                <div className="flex items-center gap-2">
                                    <div className="flex flex-1 min-w-0 items-center h-9 rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                                        <span className="pl-3 font-mono text-xs text-muted-foreground whitespace-nowrap">/api/mock/</span>
                                        <input
                                            id="team-slug"
                                            aria-label="Team URL name"
                                            value={slugInput}
                                            onChange={e => setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                                            placeholder="your-team"
                                            maxLength={32}
                                            className="h-full flex-1 min-w-0 bg-transparent pr-3 font-mono text-xs outline-none"
                                        />
                                    </div>
                                    <Button size="sm" onClick={saveSlug} disabled={savingSlug || slugInput === (currentTeam.slug ?? '') || !slugValid}>
                                        {savingSlug ? 'Saving…' : 'Save'}
                                    </Button>
                                </div>
                                <p className={cn("text-xs leading-relaxed", slugValid ? "text-muted-foreground" : "text-destructive")}>
                                    {!slugValid
                                        ? '3–32 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen.'
                                        : currentTeam.slug
                                            ? <>URLs look like <code className="font-mono">/api/mock/{currentTeam.slug}/your/path</code>. Changing it breaks links that use the old name; links with the team ID keep working.</>
                                            : 'Not saved yet.'}
                                </p>
                            </Row>
                            <Row title="Team ID" description="Always works in mock URLs, even after renaming.">
                                <CopyField value={currentTeam.id} />
                            </Row>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <SectionTitle>API keys</SectionTitle>
                        <div className="rounded-lg border bg-card divide-y">
                            <Row
                                title="Keys"
                                description={<>Endpoints with <strong className="font-medium text-foreground">Require API key</strong> on must send one of these in the <code className="font-mono">x-api-key</code> header. Other endpoints stay public.</>}
                            >
                                {apiKeys.length === 0 && (
                                    <p className="text-xs text-muted-foreground rounded-md border border-dashed p-4 text-center">No API keys yet.</p>
                                )}
                                {apiKeys.map(k => (
                                    <div key={k.id} className="flex items-center gap-2">
                                        <div className="flex-1 min-w-0"><CopyField value={k.key} /></div>
                                        <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive" title="Rotate key" aria-label="Rotate key" onClick={() => rotateApiKey(k.id)}>
                                            <RefreshCw className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                ))}
                                <Button size="sm" variant="outline" onClick={createApiKey}>
                                    <Plus className="h-3.5 w-3.5 mr-1.5" /> Generate key
                                </Button>
                            </Row>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <SectionTitle>Members of {currentTeam.name}</SectionTitle>
                        <div className="rounded-lg border bg-card overflow-hidden">
                            {members.length === 0 ? (
                                <p className="p-6 text-xs text-muted-foreground flex items-center gap-2"><Users className="h-4 w-4" /> No members.</p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b text-xs text-muted-foreground">
                                            <th className="h-10 px-6 text-left font-medium">User ID</th>
                                            <th className="h-10 px-6 text-left font-medium">Role</th>
                                            <th className="h-10 px-6 text-left font-medium hidden sm:table-cell">Joined</th>
                                            <th className="h-10 px-6 w-12"><span className="sr-only">Actions</span></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {members.map(m => (
                                            <tr key={m.id}>
                                                <td className="px-6 py-3 font-mono text-xs truncate max-w-[12rem]">{m.user_id}</td>
                                                <td className="px-6 py-3">
                                                    <Badge variant={m.role === 'owner' ? 'default' : 'outline'} className="capitalize text-[10px]">{m.role}</Badge>
                                                </td>
                                                <td className="px-6 py-3 text-xs text-muted-foreground hidden sm:table-cell">{new Date(m.created_at).toLocaleDateString()}</td>
                                                <td className="px-6 py-3 text-right">
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Member actions"><MoreVertical className="h-4 w-4" /></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onClick={() => toast.info("Editing roles is coming soon")}>Edit role</DropdownMenuItem>
                                                            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => toast.info("Removing members is coming soon")}>
                                                                Remove member
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </>
            ) : (
                <div className="rounded-lg border border-dashed py-12 text-center">
                    <p className="text-sm font-medium">No team found</p>
                    <p className="text-xs text-muted-foreground mt-1">You don&apos;t have a team yet. Create an endpoint to get one.</p>
                </div>
            )}

            <div className="space-y-3">
                <SectionTitle>Appearance</SectionTitle>
                <div className="rounded-lg border bg-card divide-y">
                    <Row title="Theme">
                        <div className="inline-flex rounded-md border p-0.5 bg-muted/40">
                            {THEMES.map(({ value, label, icon: Icon }) => (
                                <button
                                    key={value}
                                    onClick={() => setTheme(value)}
                                    className={cn(
                                        "inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium transition-colors",
                                        theme === value ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    <Icon className="h-3.5 w-3.5" /> {label}
                                </button>
                            ))}
                        </div>
                    </Row>
                    <Row title="Primary color" description="Buttons, active states and accents.">
                        <div className="flex flex-wrap items-center gap-3">
                            {PRIMARY_COLORS.map(color => (
                                <button
                                    key={color.name}
                                    onClick={() => applyPrimaryColor(color.name)}
                                    className={cn(
                                        "h-8 w-8 rounded-full flex items-center justify-center ring-offset-2 ring-offset-card transition-all",
                                        primaryColor === color.name ? "ring-2 ring-foreground" : "hover:scale-110",
                                    )}
                                    style={{ backgroundColor: color.light }}
                                    title={color.name}
                                    aria-label={color.name}
                                    aria-pressed={primaryColor === color.name}
                                >
                                    {primaryColor === color.name && <Check className="h-4 w-4 text-white" />}
                                </button>
                            ))}
                        </div>
                    </Row>
                </div>
            </div>

            {currentTeam && (
                <div className="space-y-3">
                    <SectionTitle className="text-destructive">Danger zone</SectionTitle>
                    <div className="rounded-lg border border-destructive/40 bg-destructive/5">
                        <Row title="Clear request logs" description="Delete all request history and reset analytics. This cannot be undone.">
                            <Button variant="destructive" size="sm" onClick={clearLogs} disabled={clearing}>
                                {clearing && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                                Clear all logs
                            </Button>
                        </Row>
                    </div>
                </div>
            )}
        </PageShell>
    )
}
