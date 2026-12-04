// Team URL names ("slugs"): 3-32 chars, lowercase letters, digits and hyphens, no leading/trailing hyphen.
// Must match the teams_slug_format check in supabase/migrations/20261204_team_slug.sql.
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/

/** Public mock URL: uses the team's slug when set, otherwise its id. */
export const mockUrl = (origin: string, team: { id: string; slug?: string | null }, path: string) =>
    `${origin}/api/mock/${team.slug || team.id}${path}`
