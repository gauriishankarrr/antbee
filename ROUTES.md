# Routes

How every URL in AntBee is handled: who can reach it, which Supabase key it uses, and what it does.

## 1. Middleware (runs first on every request)

Defined in [middleware.ts](middleware.ts) → [lib/supabase/middleware.ts](lib/supabase/middleware.ts).

- **Skipped for:** `/_next/static`, `/_next/image`, `favicon.ico`, and any `.svg/.png/.jpg/.jpeg/.gif/.webp` file.
- **On every other request** it refreshes the Supabase session cookie (`auth.getUser()`).
- **Signed out** → redirected to `/login`, **unless** the path starts with one of:

| Public prefix | Why |
|---|---|
| `/login`, `/signup`, `/forgot-password` | Sign-in pages |
| `/auth` | OAuth / email callback, password reset, error page |
| `/api/health` | Uptime checks |
| `/api/mock` | Mocks are called by external clients |
| `/view`, `/api/content` | Shared file links |

Signed-in users are not redirected away from `/login`.

## 2. Supabase keys

| Client | File | Key | RLS | Used by |
|---|---|---|---|---|
| Browser | [lib/supabase/client.ts](lib/supabase/client.ts) | anon + user session | Yes | All dashboard pages |
| Server | [lib/supabase/server.ts](lib/supabase/server.ts) | anon + session cookie | Yes | `/auth/callback` |
| Admin | [lib/supabase/admin.ts](lib/supabase/admin.ts) | service role (server only) | **Bypassed** | `/api/mock` reads, `/api/content`, `/view` |
| Anon (no session) | inline in `/api/mock` | anon | Yes | `request_logs` insert only |

Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (see [.env.example](.env.example)).

## 3. Route table

### Pages (sign-in required)

All are client components using the browser client, so RLS limits data to the user's teams/files.

| Path | File | What it does |
|---|---|---|
| `/` | [app/page.tsx](app/page.tsx) | Redirects to `/dashboard` |
| `/dashboard` | [dashboard/page.tsx](app/(dashboard)/dashboard/page.tsx) | Active endpoints, request totals, 24h volume chart |
| `/analytics` | [analytics/page.tsx](app/(dashboard)/analytics/page.tsx) | Latency/error stats over last 1,000 logs, CSV export |
| `/requests` | [requests/page.tsx](app/(dashboard)/requests/page.tsx) | Live request inspector (polls every 2s) |
| `/endpoints` | [endpoints/page.tsx](app/(dashboard)/endpoints/page.tsx) | List/create/pause/delete endpoints; creates "My Team" via `rpc('create_team')` on first use |
| `/endpoints/[id]` | [endpoints/[id]/page.tsx](app/(dashboard)/endpoints/[id]/page.tsx) | Response config, logs, rules, schema validation, Test button |
| `/files` | [files/page.tsx](app/(dashboard)/files/page.tsx) | Hosted files list, copy view/raw link, edit, delete |
| `/files/upload` | [files/upload/page.tsx](app/(dashboard)/files/upload/page.tsx) | Upload to `hosted_files` bucket at `<user_id>/<timestamp>_<rand>.<ext>` |
| `/host-html` | [host-html/page.tsx](app/(dashboard)/host-html/page.tsx) | Hosted files where `mime_type = text/html` |
| `/host-html/create` | [host-html/create/page.tsx](app/(dashboard)/host-html/create/page.tsx) | Paste or upload HTML |
| `/host-html/[id]/edit` | [host-html/[id]/edit/page.tsx](app/(dashboard)/host-html/[id]/edit/page.tsx) | Overwrites the same storage path (`upsert`) |
| `/gui-editor` | [gui-editor/page.tsx](app/(dashboard)/gui-editor/page.tsx) | Visual JSON editor; can import from / save to an endpoint |
| `/settings` | [settings/page.tsx](app/(dashboard)/settings/page.tsx) | Theme, API keys, team members, clear logs |
| `/design` | [design/page.tsx](app/(dashboard)/design/page.tsx) | Component showcase (not in sidebar) |

### Auth pages (public)

| Path | File | What it does |
|---|---|---|
| `/login` | [login/page.tsx](app/(auth)/login/page.tsx) | Email/password, GitHub, Google |
| `/signup` | [signup/page.tsx](app/(auth)/signup/page.tsx) | Email/password, GitHub |
| `/forgot-password` | [forgot-password/page.tsx](app/(auth)/forgot-password/page.tsx) | Sends reset email → `/auth/callback?next=/auth/update-password` |
| `/auth/callback` | [callback/route.ts](app/auth/callback/route.ts) | Exchanges `?code=` for a session, redirects to `next` (default `/dashboard`). `next` must start with a single `/`, otherwise `/dashboard` (blocks off-site redirects). Failure → `/auth/auth-code-error` |
| `/auth/update-password` | [update-password/page.tsx](app/auth/update-password/page.tsx) | Sets new password, then `/dashboard` |
| `/auth/auth-code-error` | [auth-code-error/page.tsx](app/auth/auth-code-error/page.tsx) | Invalid/expired link message |

### Public API & share links

| Path | Methods | File |
|---|---|---|
| `/api/health` | GET | [health/route.ts](app/api/health/route.ts) → `{ status: "ok", timestamp }` |
| `/api/mock/...` | GET POST PUT DELETE PATCH | [mock/[...slug]/route.ts](app/api/mock/[...slug]/route.ts), see §4 |
| `/api/audio/[id]/now-playing` | GET | [route.ts](app/api/audio/[id]/now-playing/route.ts) → title/artist/album/artwork + stream URLs |
| `/api/audio/[id]/live` | GET | [route.ts](app/api/audio/[id]/live/route.ts) → endless looped MP3 stream, paced at its bitrate |
| `/api/content/[id]/[filename]` | GET | [content/route.ts](app/api/content/[id]/[filename]/route.ts), see §5 |
| `/view/[id]` | page | [view/[id]/page.tsx](app/view/[id]/page.tsx), see §5 |

## 4. Mock requests: `/api/mock/...`

```
/api/mock/<team_name>/<path>  when the team has a URL name (Settings → Team URL name); copied by "Copy URL"
/api/mock/<team_id>/<path>    always works; copied when no name is set
/api/mock/<path>              legacy, works only while one team owns <path>
```

A first segment that looks like a team name (3–32 chars, `a-z 0-9 -`) but matches no endpoint in that team falls back to the legacy lookup, so old links like `/api/mock/car/home` keep working (one extra query).

Steps, in order:

1. **Env check:** URL, anon key and service key must exist, otherwise **500**.
2. **Split the URL:** if the first segment is a UUID it is the `team_id`; the rest becomes the path.
   `/api/mock/3f2c…/users/1` → team `3f2c…`, path `/users/1`.
3. **Find the endpoint** (service role, one query that also embeds its rules, responses and team API keys): exact match on `path` + HTTP `method`, plus `team_id` if given. No `:param` wildcards.
   - 0 matches → **404** `{ error, path, method }`
   - 2+ matches (legacy URL, several teams) → **409** asking for the team-scoped URL
4. **Paused** (`is_active = false`) → **503**.
5. **API key:** only if the endpoint has `require_api_key = true` (the "Require API Key" switch on the endpoint page). Then the request must send one of the team's active keys in `x-api-key`, otherwise **401**. Endpoints are public by default.
6. **Load** rules (by `priority` ascending) and responses (oldest first). No responses → **200** `{ message: "No response configured" }`.
7. **Default response** = oldest `endpoint_responses` row.
8. **Rules**, first match wins:
   - Value source: `header` (by name), `query` (by key), or `body` (JSON, dot path like `data.user.id`).
   - Operators: `equals`, `not_equals`, `contains`, `exists`, `deep_equals` (compares JSON).
   - A missing value matches **only** `not_equals`.
   - On match: if the rule has `action_status` / `action_body`, override status/body and stop; else if it has `response_id`, use that response and stop.
9. **Delay:** sleep `delay_ms`.
10. **Log** to `request_logs` with the **anon key**. RLS allows it only for active endpoints. `authorization`, `cookie`, `x-api-key` are stored as `[redacted]`. No `.select()`; runs in `after()` once the response is sent, and a failed insert is only logged.
11. **Respond:** JSON body, chosen status (default 200), configured headers plus `X-AntBee-Rules-Count` and `X-AntBee-Matched-Rule` (if any).

**Other methods:** Next.js handles these itself. `OPTIONS` returns 204 with an `Allow` header. `HEAD` runs the GET handler, but `req.method` is `HEAD`, so no endpoint matches and it returns 404. Anything else returns 405.

**No CORS:** the route sends no `Access-Control-Allow-*` headers and preflight `OPTIONS` gets none either. Browser calls from another origin fail unless you add those headers to the endpoint's response headers. Even then, preflighted requests (custom headers like `x-api-key`, or JSON POSTs) are blocked.

**Test button** (endpoint page): uses the team-scoped URL. A public GET opens a new tab; otherwise it `fetch`es (sending `x-api-key` if the endpoint requires it) and shows the result in a toast.

## 5. Hosted files

### `/api/content/[id]/[filename]` (raw file)

1. Look up `hosted_files` by `id` (service role; the table is owner-only under RLS). `filename` is cosmetic and not checked.
2. Not found → **404**. Expired (`expires_at` in the past) → **410**.
3. Download from the private `hosted_files` bucket. Missing object → **404**.
4. `rpc('increment_file_views')`. Failure is only logged.
5. Respond with the stored `mime_type` and:
   - `X-Content-Type-Options: nosniff`
   - `Cache-Control: public, max-age=60`
   - `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-modals` for everything **except** PNG/JPEG/GIF/WebP/AVIF/BMP/ICO, PDF, video and audio.
     The sandbox runs HTML/SVG/JS in an isolated origin so a hosted page cannot read the dashboard session. Hosted pages therefore cannot use cookies or `localStorage`.

### `/view/[id]` (preview page)

Server page, service role lookup. Not found → 404 page; expired → "Link Expired". Otherwise renders a preview (`<img>` for images, sandboxed `<iframe>` for everything else) and a Code tab for text types that fetches `/api/content/...`.

## 6. Status codes at a glance

| Code | Where | Meaning |
|---|---|---|
| 307 → `/login` | middleware | Signed out on a protected path |
| 401 | `/api/mock` | Endpoint requires an API key, header missing/wrong |
| 404 | `/api/mock`, `/api/content`, `/view` | No such endpoint (incl. any `HEAD`) / file / storage object |
| 405 | `/api/mock` | Methods other than GET/POST/PUT/DELETE/PATCH/HEAD/OPTIONS |
| 409 | `/api/mock` | Legacy URL matches several teams |
| 410 | `/api/content` | File expired |
| 500 | `/api/mock`, `/api/content` | Missing env vars / unexpected error |
| 503 | `/api/mock` | Endpoint paused |
