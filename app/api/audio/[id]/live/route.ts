import { NextRequest, NextResponse } from 'next/server'
import { anonClient, getAudio, missingFile } from '@/lib/audio'
import { mp3Info } from '@/lib/mp3'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // Vercel cap; the stream ends just before it and the player reconnects

/**
 * Live radio from one MP3: loops forever, paced at the file's bitrate, and joins at the
 * position the wall clock says (everyone hears the same moment). MP3 only: the loop is
 * a byte concatenation, which only frame-based formats survive.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const f = await getAudio(id)
    if (!f) return missingFile(id)
    if (!f.mime_type.startsWith('audio/')) return NextResponse.json({ error: 'Audio file not found' }, { status: 404 })
    if (f.expires_at && new Date(f.expires_at) < new Date()) return NextResponse.json({ error: 'File has expired' }, { status: 410 })

    // shortcut: downloads the whole file per listener; add an in-memory cache if many listeners.
    const { data: { publicUrl } } = anonClient().storage.from('hosted_files').getPublicUrl(f.storage_path)
    const upstream = await fetch(publicUrl)
    if (!upstream.ok) return NextResponse.json({ error: 'File content not found' }, { status: 404 })
    const mp3 = mp3Info(Buffer.from(await upstream.arrayBuffer()))
    if (!mp3) return NextResponse.json({ error: 'Live loop supports MP3 files only' }, { status: 415 })

    const { audio, kbps } = mp3
    const bytesPerSec = kbps * 125
    const total = audio.length
    const CHUNK_MS = 250, BURST_S = 2
    const chunk = Math.floor(bytesPerSec * CHUNK_MS / 1000)
    let pos = Math.floor(((Date.now() / 1000) % (total / bytesPerSec)) * bytesPerSec)
    const t0 = Date.now()
    const deadline = t0 + (maxDuration - 10) * 1000
    let sent = 0

    const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
            if (Date.now() > deadline) return controller.close()
            // Stay BURST_S ahead of real time so the player's buffer fills, then run at 1x.
            const wait = t0 + (sent / bytesPerSec - BURST_S) * 1000 - Date.now()
            if (wait > 0) await new Promise(r => setTimeout(r, wait))
            const size = sent === 0 ? chunk * (BURST_S * 1000 / CHUNK_MS) : chunk
            const out = new Uint8Array(size)
            for (let off = 0; off < size;) {
                const n = Math.min(size - off, total - pos)
                out.set(audio.subarray(pos, pos + n), off)
                off += n
                pos = (pos + n) % total
            }
            sent += size
            controller.enqueue(out)
        },
    })

    return new NextResponse(stream, {
        headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
            'icy-name': f.meta.title || f.name,
            'X-Accel-Buffering': 'no',
        },
    })
}
