import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * The user's team memberships, oldest first. The app works in the FIRST one (endpoint creation,
 * Settings, the team-name prompt), so every caller must use this same order.
 * ponytail: no team switcher; add one if users really work across several teams.
 */
export const myMemberships = (supabase: SupabaseClient, userId: string) =>
    supabase
        .from('team_members')
        .select('team_id, role, teams(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })

/** The team the app works in (oldest membership), creating "My Team" if the user has none. */
export async function ensureTeamId(supabase: SupabaseClient, userId: string): Promise<string> {
    const { data: teams, error } = await myMemberships(supabase, userId).limit(1)
    if (error) throw error
    if (teams?.[0]) return teams[0].team_id
    const { data: newId, error: teamError } = await supabase.rpc('create_team', { name: 'My Team' })
    if (teamError || !newId) throw new Error('Could not create a team. Please try again.')
    return newId as string
}
