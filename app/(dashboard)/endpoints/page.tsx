'use client'

import { toast } from "sonner"
import { useState, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Plus, Search, Play, Pause, Trash2, Loader2, AlertCircle, Network, Copy, X, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageShell, EmptyState, ShimmerRows } from '@/components/dashboard/page-shell'
import { useRouter } from 'next/navigation'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { mockUrl } from '@/lib/mock-url'
import { myMemberships } from '@/lib/team'
import { formatDistanceToNow } from 'date-fns'
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'

type Endpoint = {
    id: string
    team_id: string
    name: string
    method: string
    path: string
    is_active: boolean
    require_api_key?: boolean
    created_at: string
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

export default function EndpointsPage() {
    const supabase = createClient()
    const router = useRouter()
    const { data: endpoints = [], isLoading, refetch: fetchEndpoints } = useQuery({
        queryKey: ['endpoints'],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('endpoints')
                .select('*')
                .order('created_at', { ascending: false })

            if (error) {
                console.error("Error fetching endpoints:", error)
                throw error
            }
            return (data as Endpoint[]) || []
        }
    })

    // Team URL names for copied links. Fails harmlessly (empty) until the teams.slug migration has run.
    const { data: teamSlugs = {} } = useQuery({
        queryKey: ['team-slugs'],
        queryFn: async () => {
            const { data } = await supabase.from('teams').select('id, slug')
            return Object.fromEntries((data ?? []).map(t => [t.id, t.slug])) as Record<string, string | null>
        },
    })

    const [newEndpointName, setNewEndpointName] = useState('')
    const [newEndpointPath, setNewEndpointPath] = useState('')
    const [newEndpointMethod, setNewEndpointMethod] = useState('GET')
    const [isCreateOpen, setIsCreateOpen] = useState(false)
    const [isCreating, setIsCreating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [methodFilter, setMethodFilter] = useState('ALL')

    const filteredEndpoints = useMemo(() => {
        const lowerQ = searchQuery.toLowerCase()
        return endpoints.filter(e =>
            (methodFilter === 'ALL' || e.method === methodFilter) &&
            (!lowerQ || e.path.toLowerCase().includes(lowerQ) || e.name.toLowerCase().includes(lowerQ))
        )
    }, [endpoints, searchQuery, methodFilter])

    const handleCreateEndpoint = async () => {
        setError(null)
        setIsCreating(true)

        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error("Not authenticated")

            // 1. Get or Create Team
            let teamId: string | null = null
            const { data: teams } = await myMemberships(supabase, user.id).limit(1)

            if (teams && teams.length > 0) {
                teamId = teams[0].team_id
            } else {
                // Create a team using the secure RPC
                const { data: newTeamId, error: teamError } = await supabase.rpc('create_team', { name: 'My Team' })

                if (teamError) {
                    console.error("Team creation error:", teamError)
                    throw new Error("Could not create a team. Please try again.")
                }

                if (newTeamId) {
                    teamId = newTeamId
                }
            }

            if (!teamId) throw new Error("No team found or created")

            // 2. Create Endpoint
            const safePath = newEndpointPath.startsWith('/') ? newEndpointPath : `/${newEndpointPath}`

            const { error: endpointError } = await supabase.from('endpoints').insert({
                team_id: teamId,
                name: newEndpointName,
                method: newEndpointMethod,
                path: safePath,
            })

            if (endpointError) throw endpointError

            setIsCreateOpen(false)
            setNewEndpointName('')
            setNewEndpointPath('')
            fetchEndpoints()
            toast.success("Endpoint created successfully")
        } catch (err: any) {
            console.error("Endpoint creation failed:", err)
            let msg = err.message || "An error occurred"
            if (JSON.stringify(err).includes("function not found") || err.code === '42883') {
                msg = "System update required: Please run the latest database migration (create_team function missing)."
            }
            setError(msg)
            toast.error(msg)
        } finally {
            setIsCreating(false)
        }
    }

    const toggleEndpointStatus = async (id: string, currentStatus: boolean) => {
        await supabase.from('endpoints').update({ is_active: !currentStatus }).eq('id', id)
        await fetchEndpoints()
        toast.success(currentStatus ? "Endpoint paused" : "Endpoint activated")
    }

    const [deleteId, setDeleteId] = useState<string | null>(null)

    const handleDelete = async (id: string) => {
        await supabase.from('endpoints').delete().eq('id', id)
        await fetchEndpoints()
        toast.success("Endpoint deleted")
        setDeleteId(null)
    }


    const openCreate = () => { setError(null); setIsCreateOpen(true) }
    const filtering = !!searchQuery || methodFilter !== 'ALL'

    return (
        <PageShell
            title="Endpoints"
            description={isLoading ? 'Loading…' : `${endpoints.length} endpoint${endpoints.length === 1 ? '' : 's'} · ${endpoints.filter(e => e.is_active).length} live`}
            actions={<Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5 mr-1.5" /> New endpoint</Button>}
        >
            {(isLoading || endpoints.length > 0) && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="relative flex-1 sm:max-w-sm">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                            aria-label="Search endpoints"
                            className="h-9 pl-9 pr-8 text-sm"
                            placeholder="Search by name or path"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto">
                        {['ALL', ...METHODS].map(m => (
                            <button
                                key={m}
                                onClick={() => setMethodFilter(m)}
                                className={cn(
                                    "h-8 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors",
                                    methodFilter === m ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                                )}
                            >
                                {m === 'ALL' ? 'All' : m}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {isLoading ? (
                <ShimmerRows rows={8} />
            ) : endpoints.length === 0 ? (
                <EmptyState
                    icon={Network}
                    title="No endpoints yet"
                    description="Create a mock endpoint and get a URL you can call right away."
                    action={<Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5 mr-1.5" /> New endpoint</Button>}
                />
            ) : filteredEndpoints.length === 0 ? (
                <EmptyState
                    icon={Search}
                    title="No matching endpoints"
                    description={searchQuery ? `Nothing matches "${searchQuery}".` : `No ${methodFilter} endpoints.`}
                    action={filtering && <Button variant="outline" size="sm" onClick={() => { setSearchQuery(''); setMethodFilter('ALL') }}>Clear filters</Button>}
                />
            ) : (
                <div className="rounded-lg border bg-card overflow-hidden">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b text-xs text-muted-foreground">
                                <th className="h-10 px-4 md:px-6 text-left font-medium">Endpoint</th>
                                <th className="h-10 px-4 text-left font-medium hidden md:table-cell w-28">Status</th>
                                <th className="h-10 px-4 text-left font-medium hidden lg:table-cell w-36">Created</th>
                                <th className="h-10 px-4 md:px-6 w-32"><span className="sr-only">Actions</span></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {filteredEndpoints.map(endpoint => {
                                const slug = teamSlugs[endpoint.team_id]
                                return (
                                    <tr
                                        key={endpoint.id}
                                        onClick={() => router.push(`/endpoints/${endpoint.id}`)}
                                        className="group cursor-pointer transition-colors hover:bg-muted/40"
                                    >
                                        <td className="px-4 md:px-6 py-3.5 max-w-0 w-full">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <Badge variant={endpoint.method.toLowerCase() as 'get'} className="uppercase font-mono text-[10px] px-1.5 py-0 w-14 justify-center shrink-0">
                                                    {endpoint.method}
                                                </Badge>
                                                <div className="min-w-0">
                                                    <Link
                                                        href={`/endpoints/${endpoint.id}`}
                                                        onClick={e => e.stopPropagation()}
                                                        className="flex items-center gap-1.5 font-medium truncate group-hover:text-primary"
                                                    >
                                                        <span className="truncate">{endpoint.name}</span>
                                                        {endpoint.require_api_key && <KeyRound className="h-3 w-3 text-muted-foreground shrink-0" aria-label="API key required" />}
                                                    </Link>
                                                    <p className="font-mono text-xs text-muted-foreground truncate mt-0.5">
                                                        {slug && <span className="opacity-60">{slug}</span>}{endpoint.path}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 hidden md:table-cell">
                                            <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", endpoint.is_active ? "text-green-500" : "text-muted-foreground")}>
                                                <span className={cn("h-1.5 w-1.5 rounded-full", endpoint.is_active ? "bg-green-500" : "bg-muted-foreground/50")} />
                                                {endpoint.is_active ? "Live" : "Paused"}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-muted-foreground whitespace-nowrap hidden lg:table-cell">
                                            {formatDistanceToNow(new Date(endpoint.created_at), { addSuffix: true })}
                                        </td>
                                        <td className="px-4 md:px-6 py-3.5" onClick={e => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-0.5 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                                                <Button
                                                    variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                    title="Copy URL" aria-label="Copy URL"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(mockUrl(window.location.origin, { id: endpoint.team_id, slug }, endpoint.path))
                                                        toast.success("Copied URL to clipboard")
                                                    }}
                                                >
                                                    <Copy className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button
                                                    variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                    onClick={() => toggleEndpointStatus(endpoint.id, endpoint.is_active)}
                                                    title={endpoint.is_active ? "Pause" : "Make live"} aria-label={endpoint.is_active ? "Pause" : "Make live"}
                                                >
                                                    {endpoint.is_active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                                                </Button>
                                                <Button
                                                    variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                                    onClick={() => setDeleteId(endpoint.id)}
                                                    title="Delete" aria-label="Delete"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>New endpoint</DialogTitle>
                        <DialogDescription>Pick a method and path. You can set the response next.</DialogDescription>
                    </DialogHeader>
                    <form
                        className="space-y-4"
                        onSubmit={e => { e.preventDefault(); handleCreateEndpoint() }}
                    >
                        {error && (
                            <div className="p-3 rounded-md bg-destructive/10 text-destructive text-xs flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                            </div>
                        )}
                        <div className="space-y-2">
                            <Label htmlFor="name" className="text-xs font-medium">Name</Label>
                            <Input id="name" autoFocus value={newEndpointName} onChange={e => setNewEndpointName(e.target.value)} placeholder="Get users" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="path" className="text-xs font-medium">Method and path</Label>
                            <div className="flex gap-2">
                                <Select value={newEndpointMethod} onValueChange={setNewEndpointMethod}>
                                    <SelectTrigger className="w-28 font-mono text-xs" aria-label="Method"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {METHODS.map(m => <SelectItem key={m} value={m} className="font-mono text-xs">{m}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <Input id="path" value={newEndpointPath} onChange={e => setNewEndpointPath(e.target.value)} placeholder="/api/users" className="font-mono text-sm" />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="ghost" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={isCreating || !newEndpointName.trim() || !newEndpointPath.trim()}>
                                {isCreating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {isCreating ? 'Creating…' : 'Create endpoint'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <DeleteConfirmDialog
                open={!!deleteId}
                onOpenChange={(open) => !open && setDeleteId(null)}
                onConfirm={() => deleteId && handleDelete(deleteId)}
                title="Delete endpoint"
                description="This deletes the endpoint, its responses and rules. This cannot be undone."
            />
        </PageShell>
    )
}
