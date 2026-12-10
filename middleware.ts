import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
    return await updateSession(request)
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for the ones starting with:
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - api/mock, api/content, api/audio, api/health: public routes that never use the session,
         *   so skip the Supabase auth round trip on every call
         */
        '/((?!_next/static|_next/image|favicon.ico|api/mock|api/content|api/audio|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
}
