'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { PageShell, EmptyState, ShimmerRows } from '@/components/dashboard/page-shell'
import { Plus, Copy, Trash2, ExternalLink, Code as CodeIcon, Clock, Pencil, Eye } from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { formatDistanceToNow } from 'date-fns'

interface HostedFile {
    id: string
    name: string
    mime_type: string
    size: number
    expiry_type: string
    expires_at: string | null
    views: number
    created_at: string
    storage_path: string
}

export default function HostHtmlListPage() {
    const supabase = createClient()
    const { data: files = [], isLoading: loading, refetch: fetchFiles } = useQuery({
        queryKey: ['hosted_html'],
        queryFn: async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return []

            const { data, error } = await supabase
                .from('hosted_files')
                .select('*')
                .eq('user_id', user.id)
                .eq('mime_type', 'text/html') // FILTER ONLY HTML
                .order('created_at', { ascending: false })

            if (error) {
                console.error('Error fetching html files:', error)
                toast.error('Failed to load pages')
                throw error
            }
            return data || []
        }
    })

    const [deleteState, setDeleteState] = useState<{ id: string, storagePath: string } | null>(null)

    const handleDelete = (id: string, storagePath: string) => {
        setDeleteState({ id, storagePath })
    }

    const confirmDelete = async (id: string, storagePath: string) => {
        try {
            await supabase.storage.from('hosted_files').remove([storagePath])
            const { error: dbError } = await supabase.from('hosted_files').delete().eq('id', id)
            if (dbError) throw dbError
            toast.success('Page deleted')
            fetchFiles()
            setDeleteState(null)
        } catch (error) {
            console.error('Error deleting page:', error)
            toast.error('Failed to delete page')
        }
    }

    const copyLink = (id: string, name: string) => {
        const baseUrl = window.location.origin
        // Use raw content API directly for HTML rendering
        const url = `${baseUrl}/api/content/${id}/${name}`
        navigator.clipboard.writeText(url)
        toast.success('Direct link copied to clipboard')
    }

    const openPage = (id: string, name: string) => {
        const url = `/api/content/${id}/${name}`
        window.open(url, '_blank')
    }

    return (
        <PageShell
            title="Host HTML"
            description="Host static HTML pages with direct render links."
            actions={
                <Button size="sm" asChild>
                    <Link href="/host-html/create"><Plus className="h-3.5 w-3.5 mr-1.5" /> New page</Link>
                </Button>
            }
        >
            {loading ? (
                <ShimmerRows />
            ) : files.length === 0 ? (
                <EmptyState
                    icon={CodeIcon}
                    title="No HTML pages yet"
                    description="Paste HTML and get a link that renders it directly in the browser."
                    action={<Button size="sm" asChild><Link href="/host-html/create"><Plus className="h-3.5 w-3.5 mr-1.5" /> New page</Link></Button>}
                />
            ) : (
                <div className="rounded-lg border bg-card divide-y">
                    {files.map((file) => (
                        <div key={file.id} className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-muted/30 transition-colors">
                            <div className="h-9 w-9 shrink-0 rounded-md bg-orange-500/10 text-orange-500 flex items-center justify-center">
                                <CodeIcon className="h-4 w-4" />
                            </div>
                            <Link href={`/host-html/${file.id}/edit`} className="min-w-0 flex-1">
                                <span className="block text-sm font-medium truncate hover:underline" title={file.name}>{file.name}</span>
                                <span className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{formatDistanceToNow(new Date(file.created_at), { addSuffix: true })}</span>
                                    <span>·</span>
                                    <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{file.views}</span>
                                    <span>·</span>
                                    <span>{file.expiry_type !== 'never' && file.expires_at ? `Expires in ${formatDistanceToNow(new Date(file.expires_at))}` : 'Never expires'}</span>
                                </span>
                            </Link>
                            <div className="flex items-center gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8" asChild title="Edit page">
                                    <Link href={`/host-html/${file.id}/edit`} aria-label="Edit page"><Pencil className="h-3.5 w-3.5" /></Link>
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openPage(file.id, file.name)} title="Open page" aria-label="Open page">
                                    <ExternalLink className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => copyLink(file.id, file.name)} title="Copy direct link" aria-label="Copy direct link">
                                    <Copy className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => handleDelete(file.id, file.storage_path)} title="Delete" aria-label="Delete">
                                    <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <DeleteConfirmDialog
                open={!!deleteState}
                onOpenChange={(open) => !open && setDeleteState(null)}
                onConfirm={() => deleteState && confirmDelete(deleteState.id, deleteState.storagePath)}
                title="Delete Page"
                description="Are you sure you want to delete this page? This cannot be undone."
            />
        </PageShell>
    )
}
