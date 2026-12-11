import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Types a browser renders inertly (no script access to our origin). Everything else
// (HTML, SVG, JS, XML...) is served with a CSP sandbox so it runs in an opaque origin
// and cannot read the dashboard's session.
const INERT_TYPES = /^(image\/(png|jpe?g|gif|webp|avif|bmp|x-icon)|application\/pdf|video\/|audio\/)/i

export async function GET(
    request: NextRequest,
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
            // 410 if the file existed and was deleted, 404 if the id never did.
            const { data: gone } = dbError ? { data: false } : await supabase.rpc('file_was_deleted', { p_id: id })
            return gone ? new NextResponse('File has been deleted', { status: 410 }) : new NextResponse('File not found', { status: 404 })
        }

        if (fileData.expires_at && new Date(fileData.expires_at) < new Date()) {
            return new NextResponse('File has expired', { status: 410 })
        }

        const { data: { publicUrl } } = supabase.storage.from('hosted_files').getPublicUrl(fileData.storage_path)
        // Pass Range through: audio players (iOS/CarPlay AVPlayer especially) need 206 responses to play and seek.
        const range = request.headers.get('range')
        const upstream = await fetch(publicUrl, range ? { headers: { range } } : undefined)
        if (!upstream.ok) {
            console.error('[API/Content] Storage Error:', upstream.status)
            return new NextResponse(upstream.status === 416 ? 'Range not satisfiable' : 'File content not found', { status: upstream.status === 416 ? 416 : 404 })
        }

        // Count a view only for the first request of a playback (not every seek/range chunk).
        if (!range || range.startsWith('bytes=0-')) {
            const { error: viewError } = await supabase.rpc('increment_file_views', { file_id: id })
            if (viewError) console.error('[API/Content] View count error:', viewError)
        }

        const headers: Record<string, string> = {
            'Content-Type': fileData.mime_type,
            'X-Content-Type-Options': 'nosniff',
            // Short cache so expiry and view counts stay roughly accurate.
            'Cache-Control': 'public, max-age=60',
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
        }
        const contentRange = upstream.headers.get('content-range')
        if (contentRange) headers['Content-Range'] = contentRange
        // Only forward the length when the body wasn't re-encoded on the way (fetch decodes gzip).
        const length = upstream.headers.get('content-length')
        if (length && !upstream.headers.get('content-encoding')) headers['Content-Length'] = length
        if (!INERT_TYPES.test(fileData.mime_type)) {
            headers['Content-Security-Policy'] = 'sandbox allow-scripts allow-forms allow-popups allow-modals'
        }

        return new NextResponse(upstream.body, { status: upstream.status, headers })
    } catch (error) {
        console.error('[API/Content] Error:', error)
        return new NextResponse('Internal Server Error', { status: 500 })
    }
}
