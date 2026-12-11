import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const CORS = { 'Access-Control-Allow-Origin': '*' }

export const anonClient = () =>
    createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
    })

export type AudioFile = {
    name: string; mime_type: string; size: number; storage_path: string
    expires_at: string | null
    meta: { title?: string; artist?: string; album?: string; artwork_url?: string; duration?: number }
}

/** One file's row via the get_public_audio rpc, or null if it doesn't exist. */
export async function getAudio(id: string): Promise<AudioFile | null> {
    const { data } = await anonClient().rpc('get_public_audio', { p_id: id })
    return data?.[0] ?? null
}

/** Response for an id with no file: 410 if it was deleted, 404 if it never existed. */
export async function missingFile(id: string) {
    const { data: gone } = await anonClient().rpc('file_was_deleted', { p_id: id })
    return gone
        ? NextResponse.json({ error: 'File has been deleted' }, { status: 410, headers: CORS })
        : NextResponse.json({ error: 'Audio file not found' }, { status: 404, headers: CORS })
}
