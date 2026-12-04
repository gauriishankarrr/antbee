"use client"

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { SLUG_RE } from '@/lib/mock-url'
import { myMemberships } from '@/lib/team'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)

/**
 * Blocking dialog shown on every dashboard page until the user's team has a URL name (teams.slug).
 * Uniqueness is enforced by the teams_slug_key index; a clash comes back as error 23505.
 */
export function TeamSlugPrompt() {
    const supabase = createClient()
    const queryClient = useQueryClient()
    const [slug, setSlug] = useState<string | null>(null) // null = untouched, show the suggestion
    const [error, setError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    const { data } = useQuery({
        queryKey: ['team-needing-slug'],
        queryFn: async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return null
            const { data: memberships, error } = await myMemberships(supabase, user.id).limit(1)
            if (error) return null // don't lock anyone out over a failed lookup
            const suggestion = slugify(user.email?.split('@')[0] ?? '')
            // Only the team the app works in (oldest membership) needs a name.
            // Many-to-one embed: an object at runtime, typed as an array by supabase-js.
            const embedded: unknown = memberships?.[0]?.teams
            const team = (Array.isArray(embedded) ? embedded[0] : embedded) as { id: string; slug?: string | null } | undefined
            if (!team) return { teamId: null, suggestion } // no team yet: create one on save
            if (!('slug' in team) || team.slug) return null // named, or slug column missing
            return { teamId: team.id, suggestion }
        },
    })

    if (!data) return null
    const value = slug ?? data.suggestion
    const valid = SLUG_RE.test(value)

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!valid) return
        setSaving(true)
        setError(null)
        try {
            let teamId = data.teamId
            if (!teamId) {
                const { data: newId, error } = await supabase.rpc('create_team', { name: value })
                if (error) throw error
                teamId = newId as string
            }
            const { error } = await supabase.from('teams').update({ slug: value }).eq('id', teamId).select('id').single()
            if (error) throw error
            queryClient.setQueryData(['team-needing-slug'], null) // close now, don't wait for the refetch
            queryClient.invalidateQueries()
            toast.success(`Your mock URLs now start with /api/mock/${value}/`)
        } catch (err) {
            const x = err as { code?: string; message?: string }
            setError(x.code === '23505' ? `"${value}" is already taken. Try another name.` : x.message ?? 'Could not save')
            // A team may have been created before the clash; refetch so the retry updates it.
            queryClient.invalidateQueries({ queryKey: ['team-needing-slug'] })
        } finally {
            setSaving(false)
        }
    }

    return (
        <Dialog open>
            <DialogContent
                hideClose
                onEscapeKeyDown={e => e.preventDefault()}
                onInteractOutside={e => e.preventDefault()}
                className="sm:max-w-md"
            >
                <DialogHeader>
                    <DialogTitle>Name your team</DialogTitle>
                    <DialogDescription>
                        This name goes in every mock URL instead of the team ID. It must be unique, and you can change it later in Settings.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={save} className="space-y-3">
                    <div className="flex items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                        <span className="pl-3 font-mono text-sm text-muted-foreground whitespace-nowrap">/api/mock/</span>
                        <input
                            autoFocus
                            aria-label="Team URL name"
                            value={value}
                            onChange={e => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setError(null) }}
                            placeholder="your-team"
                            maxLength={32}
                            className="h-10 flex-1 min-w-0 bg-transparent pr-3 font-mono text-sm outline-none"
                        />
                    </div>
                    <p className={`text-xs ${error || (value && !valid) ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {error ?? (value && !valid
                            ? '3–32 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen.'
                            : `Example: /api/mock/${value || 'your-team'}/users/1`)}
                    </p>
                    <Button type="submit" className="w-full" disabled={!valid || saving}>
                        {saving ? 'Saving…' : 'Save team name'}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    )
}
