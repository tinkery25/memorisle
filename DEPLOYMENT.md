# Deploying Memorisle

Memorisle runs in three environments. Keep them separate: the browser build has
the Supabase URL baked in at build time, and each Edge Function deployment
allows exactly one browser origin (`APP_ORIGIN`). Sharing one Supabase project
between dev and prod would mix real learner data and break CORS.

| | Local | Dev | Production |
| --- | --- | --- | --- |
| Browser origin | `http://localhost:5173` | `https://dev.staging.memorisle.com` | `https://memorisle.com` |
| Git branch | your working branch | `dev` | `main` |
| Supabase project | dev project (recommended) | `memorisle-dev` | `memorisle` |
| Cloudflare Worker | - | `memorisle-dev` | `memorisle` |
| `APP_ORIGIN` secret | `http://localhost:5173` | `https://dev.staging.memorisle.com` | `https://memorisle.com` |

Pick one canonical host per environment (the apex, without `www`) and redirect
`www` to it at Cloudflare. `APP_ORIGIN` cannot list two origins, so the fixed dev
host `dev.staging.memorisle.com` belongs to the `memorisle-dev` Worker. The
older `memorisle.win` and `dev.memorisle.com` hosts are retired; update
`APP_ORIGIN`, the Google OAuth settings and the Supabase Auth URLs together
whenever the dev host changes.

## Branches

`dev` is the integration branch and deploys to the dev site. `main` is
production. Changes move in one direction:

```powershell
# work on dev
git checkout dev
git add -A
git commit -m "Describe the change"
git push origin dev

# after the dev site is verified
git checkout main
git merge --ff-only dev
git push origin main
git checkout dev
```

Run migrations against the dev database first, verify, then run the same file
against production. Never edit an applied migration; add the next numbered
file. `supabase/migrations/` currently ends at `017_quiz_answer_attempt_window.sql` (re-runnable).

Edge Functions are not deployed by a git push. Whenever anything under
`supabase/functions/` changes, redeploy them (dev first, then production):

```powershell
npx supabase@latest functions deploy --project-ref <DEV_PROJECT_REF>
npx supabase@latest functions deploy --project-ref ngmpbjlfeeltbllkewts
```

## First push to GitHub

I can run `git`/`gh` in this folder, but I cannot sign in to your account. Sign
in once yourself, then the repository is ready to push.

1. Install the GitHub CLI (once):
   ```powershell
   winget install --id GitHub.cli
   ```
2. Authenticate in your own terminal:
   ```powershell
   gh auth login
   ```
   Choose **GitHub.com** -> **HTTPS** -> **Login with a web browser**, then paste
   the one-time code. Never paste a personal access token into chat.
3. Create and push the repository:
   ```powershell
   gh repo create <your-username>/memorisle --private --source . --remote origin --push
   git push -u origin dev
   ```

Without the CLI, create an empty repository on github.com, then:
```powershell
git remote add origin https://github.com/<your-username>/memorisle.git
git push -u origin dev
```
The first push opens Git Credential Manager in the browser.

## Create the dev Supabase project

A second **free** project is enough; Supabase's paid branching feature is not
required. Free projects pause after about a week without traffic, so open the
dev site before a session.

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard)
   named `memorisle-dev`, in the region closest to your learners.
2. In **SQL Editor**, run these files in order, one at a time:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_atomic_quiz_attempts.sql`
   - `supabase/migrations/003_grants.sql`
   - `supabase/migrations/004_delete_account.sql`
   - `supabase/migrations/005_daily_loop.sql`
   - `supabase/migrations/006_display_name.sql`
   - `supabase/migrations/007_security_hardening.sql`
   - `supabase/migrations/008_reviews_and_energy_refill.sql`
   - `supabase/migrations/009_memorisle_branding.sql`
   - `supabase/migrations/010_upload_restrictions.sql`
   - `supabase/migrations/011_perf_indexes.sql`
   - `supabase/migrations/012_energy_always_costs.sql`
   - `supabase/migrations/013_fix_auth_trigger_email_reuse.sql`
   - `supabase/migrations/014_append_only_quiz_saves.sql`
   - `supabase/migrations/015_security_hardening_followup.sql`
   - `supabase/migrations/016_quiz_answer_checks.sql`
   - `supabase/migrations/017_quiz_answer_attempt_window.sql`

   There is no seed step. The `documents` Storage bucket, RLS policies, auth
   trigger and RPCs are created by the migrations. Sign up on the dev site to
   create the first test learner.
3. **Authentication -> Providers -> Email**: enable Email, turn **Confirm email
   off** (so first-time emails get the code immediately instead of a
   confirmation link), and enable **magic links / email OTP** with length `6`.
   In **Authentication -> Email Templates -> Magic Link**, set the subject to
   `Your Memorisle sign-in code` and paste `supabase/templates/magic-link.html`
   as the body. The login screen is passwordless: an email code signs in or
   creates the account on first verification.
4. **Authentication -> Emails -> SMTP**: add Resend (host `smtp.resend.com`,
   port `465` or `587`, username `resend`, password = Resend API key, sender
   on a verified domain). Supabase's built-in mailer only reaches team
   members.
5. **Authentication -> Settings**: set rate limits for token verification and
   email sends (Supabase enforces them). Do not enable CAPTCHA until the
   client sends a `captchaToken`.
6. **Authentication -> URL Configuration**: Site URL
   `https://dev.staging.memorisle.com`, redirect URLs
   `https://dev.staging.memorisle.com/**` and `http://localhost:5173/**`.
   Production uses `https://memorisle.com` and the same localhost entry.
   Google returns the authorization code to `/login` on the same origin, so
   both origins are already covered by the wildcard entries.
7. **Continue with Google** (optional until the provider is ready): in Google
   Cloud Console create a Web application OAuth client and add
   `https://dev.staging.memorisle.com/login` (and `https://memorisle.com/login`
   for production, `http://localhost:5173/login` for local work) to its
   **Authorized redirect URIs**. Add `https://dev.staging.memorisle.com` and
   `https://memorisle.com` as **Authorized JavaScript origins** too (the app
   derives the redirect URI from `window.location.origin`). Enable Google in
   **Authentication -> Providers -> Google** and paste the Client ID (and
   Secret). The sign-in runs on the app's own origin: `/login` redirects to
   Google with that redirect URI, the returned code goes to the public
   `google-signin` Edge Function (`verify_jwt = false`), and the page creates
   the session with `signInWithIdToken`. Google's account chooser therefore
   shows your domain instead of `<PROJECT_REF>.supabase.co`.
8. Edge Function secrets and deploy, using the **dev** project ref:
   ```powershell
   npx supabase@latest link --project-ref <DEV_PROJECT_REF>
   npx supabase@latest secrets set GEMINI_API_KEY=<key> --project-ref <DEV_PROJECT_REF>
   npx supabase@latest secrets set APP_ORIGIN=https://dev.staging.memorisle.com --project-ref <DEV_PROJECT_REF>
   npx supabase@latest secrets set GOOGLE_CLIENT_ID=<client id> GOOGLE_CLIENT_SECRET=<client secret> --project-ref <DEV_PROJECT_REF>
   npx supabase@latest functions deploy --project-ref <DEV_PROJECT_REF>
   ```
   The Google Client ID/Secret and the dev Cloudflare
   `VITE_GOOGLE_CLIENT_ID` must be the same Web OAuth client. Add
   `GOOGLE_ALLOWED_ORIGINS=<extra origin>,<another origin>` only when one
   project must accept more origins than `APP_ORIGIN` (for example
   `http://localhost:5173` during local work). Redeploy the functions after
   changing secrets.

Local shell against the dev database:
```powershell
Copy-Item .env.example .env.development.local
notepad .env.development.local   # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY for memorisle-dev
npm run dev                      # development mode loads .env.development.local
```

`.env.local` stays on the production project (it is gitignored). To build the
dev bundle locally: `npm run build -- --mode development`.

## Public pages, prerendering and the Worker

The app is no longer one HTML document. `npm run build` does four things:

1. `vite build --ssr src/public/ssr-entry.tsx --outDir dist-ssr` renders the
   public React pages to markup.
2. `vite build` produces the browser bundle and `dist/index.html`.
3. `scripts/prerender.mjs` writes `dist/index.html`, `about.html`,
   `privacy.html`, `terms.html`, `app-shell.html` and `sitemap.xml`. Each
   public file gets its own title, description, canonical URL, Open Graph tags
   and JSON-LD. The JSON-LD hashes are added to the CSP in `dist/_headers`.
4. `scripts/noindex.mjs` runs as `postbuild`; on the dev project it marks every
   generated HTML file, `robots.txt` and the `X-Robots-Tag` header as
   non-indexable.

Titles, descriptions, FAQ/HowTo copy and JSON-LD live in `src/public/site.ts`.
Edit them there, never in the generated `dist/` files.

Requests are routed like this:

| Request | Response |
| --- | --- |
| `/`, `/about`, `/privacy`, `/terms` | Pre-rendered HTML from static assets |
| `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/assets/*` | Static assets |
| `/app`, `/app/*`, `/login` | `app-shell.html` with `X-Robots-Tag: noindex` |
| `/upload`, `/reviews`, `/profile`, `/islands/*`, `/review/*`, `/quiz/*` | `301` to the matching `/app/...` URL, query preserved |
| Anything else | `app-shell.html` with a real `404` status, so the tired-Pippin page renders without a soft 404 |

`wrangler.jsonc` keeps `not_found_handling: "none"`. Do **not** switch it to
`"single-page-application"`: that answers every unknown URL with `index.html`
and a 200. Do not add a root `404.html` either; the friendly 404 is the React
route `path="*"` in `src/App.tsx`, served inside the app shell by
`worker/index.js`.

## Cloudflare Workers (static assets + Worker entry)

Two config files make that work:

- `wrangler.jsonc` — Worker `memorisle`, `main: worker/index.js`, assets from
  `./dist` with the `ASSETS` binding, `previews: {}` and `preview_urls: true`.
- `wrangler.dev.jsonc` — the same shape with Worker name `memorisle-dev`. Keep
  the two files separate so a dev build can never deploy over production.

Create two projects from the same repository:

| Setting | Production project (`memorisle`) | Dev project (`memorisle-dev`) |
| --- | --- | --- |
| Production branch | `main` | `dev` |
| Build command | `npm run build` | `npm run build` |
| Deploy command | `npx wrangler deploy` | `npx wrangler deploy --config wrangler.dev.jsonc` |
| Preview command | `npx wrangler preview` | `npx wrangler preview --config wrangler.dev.jsonc` |
| Enable Preview builds | optional; previews are noindex | optional |
| Protect with Cloudflare Access | off | off |
| Path | `/` | `/` |
| Root directory | `/` | `/` |
| `NODE_VERSION` | `22` | `22` |
| `VITE_SUPABASE_URL` | prod project URL | dev project URL |
| `VITE_SUPABASE_ANON_KEY` | prod publishable key | dev publishable key |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Web client ID (public) | same Web client ID |
| `NOINDEX` | *(not set)* | `1` |
| Custom domain | `memorisle.com` | `dev.staging.memorisle.com` |

Notes that matter:

- `VITE_*` values are baked into the browser bundle at build time. They are
  public by design (the publishable key is safe in the client); still mark them
  **Encrypt** in the dashboard so they stay out of build logs. Never put the
  service-role key in a `VITE_` variable.
- `NOINDEX=1` is the dev-only switch. `scripts/noindex.mjs` runs after
  prerendering and rewrites `dist/robots.txt` to `Disallow: /`, adds
  `X-Robots-Tag: noindex, nofollow` to the global `_headers` block, and flips
  the `<meta name="robots">` tag in every generated HTML file (public pages and
  the app shell). Production never sets the flag, so `memorisle.com` stays
  indexable.
- Preview deployments (`npx wrangler preview`) need `previews: {}` in the
  Wrangler config and `wrangler >= 4.135`. Their `*.workers.dev` URLs get an
  automatic noindex header. A preview attached to a **custom domain** does not,
  which is why `NOINDEX=1` belongs in the preview environment too.
- `public/_headers` is copied into `dist/` and applied by Workers to asset
  responses. It sets the CSP, the security headers, `X-Robots-Tag` for
  `/app/*`, `/login` and `/app-shell.html`, and a one-year immutable cache for
  the hashed `/assets/*` files.
- `npx wrangler dev` serves `dist/` locally with the same Worker entry,
  `_headers` and 404 behaviour, which is the quickest way to check routing or a
  header change before pushing. Run `npm run build` first.
- The PWA service worker is production-only. After a deploy, hard-refresh once
  (or unregister the service worker) before judging whether the new bundle is
  live. The service worker precaches static assets only: every navigation goes
  to the network so the Worker can answer with the right HTML and status. Do
  not add Workbox's `navigateFallback`; it would serve the app shell to `/`,
  `/about` and unknown paths with a cached `200`, hiding the prerendered pages
  and the real 404.
- Vite 7 needs Node 20.19+ or 22.12+, so pin `NODE_VERSION=22` rather than
  trusting the platform default. The repo also has `.nvmrc` set to `22`.

### First deploy, click by click

The current dashboard flow is **Workers & Pages -> Create -> Connect to Git**
(the older "Pages" tab is not used here).

1. Push `main` (already done): `git push origin main`.
2. **Workers & Pages -> Create** -> **Connect to Git** (or **Import a
   repository**). Authorise GitHub and pick `tinkery25/memorisle`.
3. Project name `memorisle`; production branch `main`.
4. Build command `npm run build`. Deploy command stays `npx wrangler deploy`.
5. Leave **Protect with Cloudflare Access** off. The app has its own Supabase
   sign-in; Access would block the login page itself.
6. Under **Advanced settings**, set **Path** to `/`.
7. **API token**: leave **Create new token** selected. Cloudflare creates and
   stores the token; never paste a token into chat.
8. **Build variables and secrets** (Production): add `NODE_VERSION=22`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Copy the Supabase values from
   `.env.local`; tick **Encrypt** for both.
9. **Deploy**. The first build takes about two minutes.
10. Open the `*.workers.dev` URL and check that the app boots and sign-in
    works.
11. **Settings -> Domains & Routes -> Add -> Custom domain** ->
    `memorisle.com`. If the zone is on Cloudflare, the DNS record and
    certificate are created automatically; otherwise add the site to
    Cloudflare first and point the registrar's nameservers at it.
12. Add `www.memorisle.com` as a second custom domain, then create a
    **Redirect Rule** (`www.memorisle.com/*` -> `https://memorisle.com/$1`,
    301) so the canonical origin matches `APP_ORIGIN`.
13. Supabase -> **Authentication -> URL Configuration**: Site URL
    `https://memorisle.com`, redirect URLs `https://memorisle.com/**` and
    `http://localhost:5173/**`. Repeat on the dev project with
    `https://dev.staging.memorisle.com` and
    `https://dev.staging.memorisle.com/**`.
14. Create the dev project the same way, but point it at the `dev` branch,
    name it `memorisle-dev`, use the dev Supabase values, add `NOINDEX=1`,
    change the deploy command to
    `npx wrangler deploy --config wrangler.dev.jsonc`, and attach
    `dev.staging.memorisle.com`.
15. Smoke test both origins: `/`, `/about`, `/privacy`, `/terms`, `/login`,
    sign-in, upload a PDF, open an island, take a quiz, refresh `/app/reviews`
    directly, visit a nonsense path (the tired-Pippin 404), then check DevTools
    for CSP or CORS errors.
16. On the dev origin only, confirm `/robots.txt` says `Disallow: /` and the
    response carries `X-Robots-Tag: noindex`. On production, confirm
    `robots.txt` says `Allow: /`, `/sitemap.xml` lists the four public pages,
    and `/app` is still noindex.

### Deploying from this machine

The dashboard wizard is enough for day-to-day pushes. To deploy by hand, sign
in once in your own terminal — the browser approval happens locally, and no
password or token is ever typed into chat:

```powershell
npx wrangler login        # once; credentials are cached in your user profile
npm run build
npx wrangler deploy                                # production (main)
npx wrangler deploy --config wrangler.dev.jsonc    # dev (dev)
```

Check the current branch first: `wrangler deploy` publishes whatever is in
`dist/`. `npx wrangler whoami` shows the account and token in use, and
`npx wrangler dev` serves the built site locally before you push.

## Deploy routine

1. Apply new migrations to the dev database, and redeploy the Edge Functions
   when anything under `supabase/functions/` changed.
2. Push to `dev`; wait for the dev Worker build.
3. Verify on the dev origin (`https://dev.staging.memorisle.com`): sign in,
   upload or open an island, take a quiz, open **Reviews**, refill energy with
   gems, check the browser console for CSP/CORS errors, and confirm the 404
   page still appears on a nonsense path. Also confirm only the four public
   pages are indexable.
4. Merge `dev` into `main`; apply the same migrations and function deploys to
   production.
5. Wait for the production Worker build and repeat the smoke test on
   `https://memorisle.com`.
6. Submit `https://memorisle.com/sitemap.xml` in Google Search Console and
   Bing Webmaster Tools after the first production deploy that includes it,
   then check the landing page with the Rich Results Test (SoftwareApplication,
   HowTo and FAQPage are the intended types).

## Clearing uploads for deleted accounts

In-app deletion (**Delete my account** on the profile page) calls the
`delete-account` Edge Function. It removes every object under
`documents/<user-id>/` with the service role, then deletes the account and
its rows. Nothing is left in Storage.

Files are only left behind when an account is deleted around the app:
**Authentication -> Users -> Delete user** in the dashboard, the Admin API or
SQL. Those paths never run the function, so the `documents/<user-id>/` folder
stays in the private `documents` bucket.

To audit from the SQL editor (lists upload folders whose owner no longer
exists):

```sql
select distinct split_part(name, '/', 1) as orphan_user_id, count(*) as files
from storage.objects
where bucket_id = 'documents'
  and split_part(name, '/', 1) not in (select id::text from auth.users)
group by 1;
```

To remove them, run the script with the **production** project URL and its
**Secret key** (`sb_secret_...`) or legacy **service_role** JWT in your own
terminal. Do not use the publishable/anon key: it cannot read Auth users or
delete files, and the script says so before making a request. Never paste the
key into chat or commit it:

```powershell
$env:SUPABASE_URL = "https://ngmpbjlfeeltbllkewts.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<Secret key or legacy service_role key from Project Settings -> API keys>"
node scripts/cleanup-orphaned-storage.mjs            # report only
node scripts/cleanup-orphaned-storage.mjs --delete   # delete the orphan folders
```

If the Auth Admin API still rejects the key, skip it: run
`select id from auth.users;` in the SQL editor, save the output to
`active-users.txt`, and run
`node scripts/cleanup-orphaned-storage.mjs --users-from active-users.txt`
(add `--delete` to remove). The script reads the UUIDs out of the file and
never calls Auth Admin in that mode.

Delete the `SUPABASE_SERVICE_ROLE_KEY` variable from the shell afterwards
(`Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY`). The script lists Auth users,
treats each top-level UUID folder in `documents` as one uploader, skips
anything that is not a UUID folder, and only touches folders with no matching
Auth user. Direct `DELETE FROM storage.objects` in SQL is not a substitute:
use the Storage API via the script or the dashboard's file browser so the
underlying objects are removed too.

### Orphaned database rows from dashboard deletions

Deleting an account in the Auth dashboard also leaves its `public.users` row
(and cascaded study tables) behind. Migration 013 lets the same email sign up
again by clearing that stale row automatically. To audit other leftovers:

```sql
select u.id, u.email, u.created_at
from public.users u
where not exists (select 1 from auth.users a where a.id = u.id)
order by u.created_at;
```

If you want to remove them (this cascades their profiles, islands, zones,
attempts, reviews, quests and gem transactions), run:

```sql
delete from public.users u
where not exists (select 1 from auth.users a where a.id = u.id);
```

Storage files for dashboard-deleted accounts are not removed by this; use the
cleanup script above.

Rollback: open the Worker in the dashboard -> **Deployments** -> **...** ->
**Rollback**, or run `npx wrangler rollback` for the last good version.
Rollback restores code and assets only — `wrangler.jsonc`, build variables and
DNS changes need a fresh deploy. Database changes are forward-only; Supabase
free projects do not include point-in-time recovery, so keep destructive
changes behind a new migration and take a manual backup before risky ones.

## Costs

- Cloudflare Workers: the free plan covers this workload. Requests to static
  assets are free and unlimited, and custom domains and HTTPS cost nothing.
- Supabase: two free projects fit the free plan. Database branching and
  point-in-time recovery are paid (Pro, about $25/month).
- `memorisle.com`: annual registrar fee only, already paid. The older dev
  domains `memorisle.win` and `dev.memorisle.com` are not used by the app any
  more and can be cancelled once their Cloudflare records and OAuth entries
  are removed.
- Gemini: usage-based; dev testing consumes the same API key quota.
