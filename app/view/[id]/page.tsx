import { createClient } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'
import { ViewClient } from './view-client'
import { AlertCircle } from 'lucide-react'

interface PageProps {
    params: Promise<{ id: string }>
}

export default async function ViewFilePage({ params }: PageProps) {
    const { id } = await params
    // Anon key + SECURITY DEFINER rpc: returns only public metadata for this id.
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase.rpc('get_public_file', { p_id: id })
    const fileData = data?.[0]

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
