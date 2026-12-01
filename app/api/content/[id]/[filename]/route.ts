import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Types a browser renders inertly (no script access to our origin). Everything else
// (HTML, SVG, JS, XML...) is served with a CSP sandbox so it runs in an opaque origin
// and cannot read the dashboard's session.
const INERT_TYPES = /^(image\/(png|jpe?g|gif|webp|avif|bmp|x-icon)|application\/pdf|video\/|audio\/)/i

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string, filename: string }> }
) {
    try {
        const { id } = await params
        // Public link: owner-only RLS blocks anon reads, so look up with the service role.
        const supabase = createAdminClient()

        const { data: fileData, error: dbError } = await supabase
            .from('hosted_files')
            .select('storage_path, mime_type, expires_at')
            .eq('id', id)
            .single()

        if (dbError || !fileData) {
            return new NextResponse('File not found', { status: 404 })
        }

        if (fileData.expires_at && new Date(fileData.expires_at) < new Date()) {
            return new NextResponse('File has expired', { status: 410 })
        }

        const { data: fileBlob, error: storageError } = await supabase.storage
            .from('hosted_files')
            .download(fileData.storage_path)

        if (storageError || !fileBlob) {
            console.error('[API/Content] Storage Error:', storageError)
            return new NextResponse('File content not found', { status: 404 })
        }

        const { error: viewError } = await supabase.rpc('increment_file_views', { file_id: id })
        if (viewError) console.error('[API/Content] View count error:', viewError)

        const headers: Record<string, string> = {
            'Content-Type': fileData.mime_type,
            'X-Content-Type-Options': 'nosniff',
            // Short cache so expiry and view counts stay roughly accurate.
            'Cache-Control': 'public, max-age=60',
        }
        if (!INERT_TYPES.test(fileData.mime_type)) {
            headers['Content-Security-Policy'] = 'sandbox allow-scripts allow-forms allow-popups allow-modals'
        }

        return new NextResponse(fileBlob, { headers })
    } catch (error) {
        console.error('[API/Content] Error:', error)
        return new NextResponse('Internal Server Error', { status: 500 })
    }
}
