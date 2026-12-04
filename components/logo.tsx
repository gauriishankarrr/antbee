import { cn } from '@/lib/utils'

/** MockAPI mark: JSON braces around an endpoint dot. Same artwork as app/icon.svg (favicon). */
export function Logo({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 32 32" className={cn('h-8 w-8 shrink-0', className)} aria-hidden="true">
            <defs>
                <linearGradient id="mockapi-logo-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#6366F1" />
                    <stop offset="1" stopColor="#A855F7" />
                </linearGradient>
            </defs>
            <rect width="32" height="32" rx="8" fill="url(#mockapi-logo-bg)" />
            <path
                d="M12.5 8.5c-2 0-3 1-3 3v2.2c0 1.3-.8 2.3-2.3 2.3 1.5 0 2.3 1 2.3 2.3v2.2c0 2 1 3 3 3M19.5 8.5c2 0 3 1 3 3v2.2c0 1.3.8 2.3 2.3 2.3-1.5 0-2.3 1-2.3 2.3v2.2c0 2-1 3-3 3"
                fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            />
            <circle cx="16" cy="16" r="2.4" fill="#fff" />
        </svg>
    )
}
