'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LayoutDashboard, ChartLine, Route, ScrollText, FolderOpen, Globe, FileJson, Settings, LogOut, Hexagon, Sun, Moon, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useTheme } from "next-themes"
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/analytics', label: 'Analytics', icon: ChartLine },
    { href: '/endpoints', label: 'Endpoints', icon: Route },
    { href: '/requests', label: 'Logs', icon: ScrollText },
    { href: '/files', label: 'Files', icon: FolderOpen },
    { href: '/host-html', label: 'Host HTML', icon: Globe },
    { href: '/gui-editor', label: 'GUI Editor', icon: FileJson },
    { href: '/settings', label: 'Settings', icon: Settings },
]

const STORAGE_KEY = 'sidebar-collapsed'

// Collapsed state lives in localStorage (in memory if storage is blocked); read via useSyncExternalStore
// so the server render (expanded) and the client agree without a setState-in-effect.
let memoryCollapsed = false
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const readCollapsed = () => { try { return localStorage.getItem(STORAGE_KEY) === '1' } catch { return memoryCollapsed } }
const writeCollapsed = (v: boolean) => {
    memoryCollapsed = v
    try { localStorage.setItem(STORAGE_KEY, v ? '1' : '0') } catch { }
    listeners.forEach(l => l())
}

interface SidebarProps {
    className?: string
    onClose?: () => void
    /** Desktop only: show the collapse toggle and remember the state. */
    collapsible?: boolean
}

export function Sidebar({ className, onClose, collapsible = false }: SidebarProps) {
    const pathname = usePathname()
    const router = useRouter()
    const supabase = createClient()
    const { resolvedTheme, setTheme } = useTheme()
    const [userEmail, setUserEmail] = useState<string | null>(null)

    useEffect(() => {
        supabase.auth.getUser().then(({ data: { user } }) => setUserEmail(user?.email ?? null))
    }, [supabase])

    const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false)
    const toggle = useCallback(() => writeCollapsed(!readCollapsed()), [])

    // Cmd/Ctrl+B toggles the desktop sidebar.
    useEffect(() => {
        if (!collapsible) return
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'b') { e.preventDefault(); toggle() }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [collapsible, toggle])

    const handleSignOut = async () => {
        await supabase.auth.signOut()
        router.push('/login')
        router.refresh()
    }

    const mini = collapsible && collapsed
    const item = "relative group flex items-center gap-3 rounded-lg h-9 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
    const hint = (text: React.ReactNode) => mini && (
        <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md border bg-popover px-2.5 py-1 text-xs font-medium text-popover-foreground shadow-md opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0">
            {text}
        </span>
    )
    const themeLabel = <><span className="dark:hidden">Dark mode</span><span className="hidden dark:inline">Light mode</span></>
    const itemPad = mini ? "justify-center px-0" : "px-3"

    return (
        <aside className={cn(
            "flex h-screen flex-col border-r bg-card transition-[width] duration-200",
            mini ? "w-16" : "w-60",
            className,
        )}>
            {/* Brand */}
            <div className={cn("flex h-14 items-center border-b shrink-0", mini ? "justify-center" : "px-4 gap-2.5")}>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Hexagon className="h-4.5 w-4.5 fill-current" />
                </div>
                {!mini && <span className="font-semibold tracking-tight">MockAPI</span>}
            </div>

            {/* Nav */}
            <nav className={cn("flex-1 p-3 space-y-1", !mini && "overflow-y-auto")}>
                {navItems.map(({ href, label, icon: Icon }) => {
                    const isActive = pathname === href || (href !== '/dashboard' && pathname.startsWith(href))
                    return (
                        <Link
                            key={href}
                            href={href}
                            onClick={onClose}
                            aria-label={mini ? label : undefined}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(item, itemPad, isActive
                                ? "bg-primary/10 text-primary"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                        >
                            <Icon className="h-4 w-4 shrink-0" />
                            {!mini && <span className="truncate">{label}</span>}
                            {hint(label)}
                        </Link>
                    )
                })}
            </nav>

            {/* Footer */}
            <div className="border-t p-3 space-y-1 shrink-0">
                {!mini && (
                    <div className="flex items-center gap-2.5 px-3 pb-2">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium uppercase">
                            {userEmail?.[0] ?? '·'}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{userEmail ?? 'Loading…'}</p>
                    </div>
                )}
                <button
                    className={cn(item, itemPad, "w-full text-muted-foreground hover:bg-muted hover:text-foreground")}
                    onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                    aria-label={mini ? 'Toggle theme' : undefined}
                >
                    {/* CSS picks the icon/label: resolvedTheme is unknown during SSR, so branching on it breaks hydration */}
                    <Sun className="h-4 w-4 shrink-0 hidden dark:block" />
                    <Moon className="h-4 w-4 shrink-0 dark:hidden" />
                    {!mini && themeLabel}
                    {hint(themeLabel)}
                </button>
                <button
                    className={cn(item, itemPad, "w-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive")}
                    onClick={handleSignOut}
                    aria-label={mini ? 'Sign out' : undefined}
                >
                    <LogOut className="h-4 w-4 shrink-0" />
                    {!mini && <span>Sign out</span>}
                    {hint('Sign out')}
                </button>
                {collapsible && (
                    <button
                        className={cn(item, itemPad, "w-full text-muted-foreground hover:bg-muted hover:text-foreground")}
                        onClick={toggle}
                        title={mini ? undefined : 'Collapse sidebar (⌘B)'}
                        aria-label={mini ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {mini ? <PanelLeftOpen className="h-4 w-4 shrink-0" /> : <PanelLeftClose className="h-4 w-4 shrink-0" />}
                        {!mini && <span>Collapse</span>}
                        {hint('Expand sidebar  ⌘B')}
                    </button>
                )}
            </div>
        </aside>
    )
}
