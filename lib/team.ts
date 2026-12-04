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
