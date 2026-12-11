import { NextRequest, NextResponse } from 'next/server'
import { CORS, getAudio, missingFile } from '@/lib/audio'

export const dynamic = 'force-dynamic'

/** What's playing: the file's editable metadata plus its stream URLs. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const f = await getAudio(id)
    const headers = { ...CORS, 'Cache-Control': 'no-store' }
    if (!f) return missingFile(id)
    if (!f.mime_type.startsWith('audio/')) return NextResponse.json({ error: 'Audio file not found' }, { status: 404, headers })
    if (f.expires_at && new Date(f.expires_at) < new Date()) return NextResponse.json({ error: 'File has expired' }, { status: 410, headers })

    const origin = new URL(req.url).origin
    return NextResponse.json({
        id,
        title: f.meta.title || f.name.replace(/\.[^.]+$/, ''),
        artist: f.meta.artist ?? null,
        album: f.meta.album ?? null,
        artwork_url: f.meta.artwork_url ?? null,
        duration_sec: f.meta.duration ?? null,
        mime_type: f.mime_type,
        size: f.size,
        stream_url: `${origin}/api/content/${id}/${encodeURIComponent(f.name)}`,
        live_url: `${origin}/api/audio/${id}/live`,
    }, { headers })
}
