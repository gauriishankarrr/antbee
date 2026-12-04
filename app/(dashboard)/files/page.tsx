'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { PageShell, EmptyState, ShimmerRows } from '@/components/dashboard/page-shell'
import { Plus, Copy, Trash2, Eye, File as FileIcon, Pencil, Link2 } from 'lucide-react'
import Link from 'next/link'
import { formatFileSize, getExpiryLabel, type ExpiryType } from '@/lib/file-hosting'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { EditFileDialog } from '@/components/file-hosting/edit-file-dialog'
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'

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

export default function FilesPage() {
    const [editingFile, setEditingFile] = useState<HostedFile | null>(null)
    const supabase = createClient()
    const { data: files = [], isLoading: loading, refetch: fetchFiles } = useQuery({
        queryKey: ['hosted_files'],
        queryFn: async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return []

            const { data, error } = await supabase
                .from('hosted_files')
                .select('*')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false })

            if (error) {
                console.error('Error fetching files:', error)
                toast.error('Failed to load files')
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
            // Delete from Storage
            const { error: storageError } = await supabase
                .storage
                .from('hosted_files')
                .remove([storagePath])

            if (storageError) {
                console.error('Storage delete error:', storageError)
            }

            // Delete from DB
            const { error: dbError } = await supabase
                .from('hosted_files')
                .delete()
                .eq('id', id)

            if (dbError) throw dbError

            toast.success('File deleted successfully')
            fetchFiles()
            setDeleteState(null)
        } catch (error) {
            console.error('Error deleting file:', error)
            toast.error('Failed to delete file')
        }
    }

    const copyLink = (id: string, name: string, type: 'view' | 'raw') => {
        const baseUrl = window.location.origin
        // NOTE: Use /api/content for raw, /view for public view
        const url = type === 'view' ? `${baseUrl}/view/${id}` : `${baseUrl}/api/content/${id}/${name}`
        console.log(`[FilesPage] Copying ${type} link:`, url)
        navigator.clipboard.writeText(url)
        toast.success(`${type === 'view' ? 'View' : 'Raw'} link copied to clipboard`)
    }

    const isExpired = (file: HostedFile) => {
        if (!file.expires_at) return false
        return new Date(file.expires_at) < new Date()
    }

    return (
        <PageShell
            title="Files"
            description="Host and share files with optional expiry."
            actions={
                <Button size="sm" asChild>
                    <Link href="/files/upload"><Plus className="h-3.5 w-3.5 mr-1.5" /> Upload file</Link>
                </Button>
            }
        >
            {loading ? (
                <ShimmerRows />
            ) : files.length === 0 ? (
                <EmptyState
                    icon={FileIcon}
                    title="No files yet"
                    description="Upload a file to get a shareable view link and a raw link."
                    action={<Button size="sm" asChild><Link href="/files/upload"><Plus className="h-3.5 w-3.5 mr-1.5" /> Upload file</Link></Button>}
                />
            ) : (
                <div className="rounded-lg border bg-card divide-y">
                    {files.map((file) => (
                        <div key={file.id} className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-muted/30 transition-colors">
                            <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                                <FileIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium truncate" title={file.name}>{file.name}</span>
                                    {isExpired(file) && <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Expired</Badge>}
                                </div>
                                <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                                    <span className="font-mono truncate">{file.mime_type}</span>
                                    <span>·</span>
                                    <span className="shrink-0">{formatFileSize(file.size)}</span>
                                    <span>·</span>
                                    <span className="flex items-center gap-1 shrink-0"><Eye className="h-3 w-3" />{file.views}</span>
                                </div>
                            </div>
                            <Badge variant={file.expiry_type === 'never' ? 'secondary' : 'outline'} className="text-[10px]">
                                {getExpiryLabel(file.expiry_type as ExpiryType)}
                            </Badge>
                            <div className="flex items-center gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => copyLink(file.id, file.name, 'view')} title="Copy view link" aria-label="Copy view link">
                                    <Link2 className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => copyLink(file.id, file.name, 'raw')} title="Copy raw link" aria-label="Copy raw link">
                                    <Copy className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingFile(file)} title="Edit" aria-label="Edit">
                                    <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => handleDelete(file.id, file.storage_path)} title="Delete" aria-label="Delete">
                                    <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <EditFileDialog
                file={editingFile}
                open={!!editingFile}
                onOpenChange={(open) => !open && setEditingFile(null)}
                onSuccess={fetchFiles}
            />

            <DeleteConfirmDialog
                open={!!deleteState}
                onOpenChange={(open) => !open && setDeleteState(null)}
                onConfirm={() => deleteState && confirmDelete(deleteState.id, deleteState.storagePath)}
                title="Delete File"
                description="Are you sure you want to delete this file? This action cannot be undone."
            />
        </PageShell>
    )
}
