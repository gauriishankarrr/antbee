import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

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
        // Anon key only: metadata via SECURITY DEFINER rpc, bytes from the public bucket.
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
        const supabase = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
            auth: { persistSession: false, autoRefreshToken: false },
        })

        const { data, error: dbError } = await supabase.rpc('get_public_file_content', { p_id: id })
        const fileData = data?.[0]

        if (dbError || !fileData) {
            return new NextResponse('File not found', { status: 404 })
        }

        if (fileData.expires_at && new Date(fileData.expires_at) < new Date()) {
            return new NextResponse('File has expired', { status: 410 })
        }

        const { data: { publicUrl } } = supabase.storage.from('hosted_files').getPublicUrl(fileData.storage_path)
        const upstream = await fetch(publicUrl)
        if (!upstream.ok) {
            console.error('[API/Content] Storage Error:', upstream.status)
            return new NextResponse('File content not found', { status: 404 })
        }
        const fileBlob = await upstream.blob()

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
