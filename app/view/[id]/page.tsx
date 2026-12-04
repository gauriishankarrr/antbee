import { createAdminClient } from '@/lib/supabase/admin'
import { notFound } from 'next/navigation'
import { ViewClient } from './view-client'
import { AlertCircle } from 'lucide-react'

interface PageProps {
    params: Promise<{ id: string }>
}

export default async function ViewFilePage({ params }: PageProps) {
    const { id } = await params
    // Public page: owner-only RLS blocks anon reads, so look up with the service role.
    const supabase = createAdminClient()

    const { data: fileData, error } = await supabase
        .from('hosted_files')
        .select('id, name, mime_type, size, expires_at')
        .eq('id', id)
        .single()

    if (error || !fileData) {
        return notFound()
    }

    // Check Expiry
    if (fileData.expires_at && new Date(fileData.expires_at) < new Date()) {
        return (
            <div className="min-h-screen grid place-items-center bg-background p-4">
                <div className="w-full max-w-sm rounded-lg border bg-card p-6 text-center shadow-sm">
                    <div className="mx-auto mb-4 h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center">
                        <AlertCircle className="h-5 w-5 text-destructive" />
                    </div>
                    <h1 className="text-lg font-semibold">Link expired</h1>
                    <p className="text-xs text-muted-foreground mt-1.5">This file is no longer available.</p>
                </div>
            </div>
        )
    }

    return (
        <ViewClient
            id={fileData.id}
            name={fileData.name}
            mimeType={fileData.mime_type}
            size={fileData.size}
        />
    )
}
