# Deploying Memorisle

Memorisle runs in three environments. Keep them separate: the browser build has
the Supabase URL baked in at build time, and each Edge Function deployment
allows exactly one browser origin (`APP_ORIGIN`). Sharing one Supabase project
between dev and prod would mix real learner data and break CORS.

| | Local | Dev | Production |
| --- | --- | --- | --- |
| Browser origin | `http://localhost:5173` | `https://memorisle.win` | `https://memorisle.com` |
| Git branch | your working branch | `dev` | `main` |
| Supabase project | dev project (recommended) | `memorisle-dev` | `memorisle` |
| Cloudflare Worker | - | `memorisle-dev` | `memorisle` |
| `APP_ORIGIN` secret | `http://localhost:5173` | `https://memorisle.win` | `https://memorisle.com` |

Pick one canonical host per environment (the apex, without `www`) and redirect
`www` to it at Cloudflare. `APP_ORIGIN` cannot list two origins.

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
git merge --no-ff dev
git push origin main
git checkout dev
```

Run migrations against the dev database first, verify, then run the same file
against production. Never edit an applied migration; add the next numbered
file. `supabase/migrations/` currently ends at `010_upload_restrictions.sql`.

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

   There is no seed step. The `documents` Storage bucket, RLS policies, auth
   trigger and RPCs are created by the migrations. Sign up on the dev site to
   create the first test learner.
3. **Authentication -> Providers -> Email**: enable Email. For fast testing,
   turn **Confirm email** off; use a real SMTP provider before inviting anyone.
   Enable **magic links / email OTP** with length `6` only if you use the code
   path, and put `{{ .Token }}` in the **Magic Link** template
   (`supabase/templates/magic-link.html`).
4. **Authentication -> Settings**: minimum password length `6`, requirements
   **lowercase, uppercase letters and digits** (the app enforces the same).
   Set rate limits for sign-up, sign-in, token verification and email sends.
   Do not enable CAPTCHA until the client sends a `captchaToken`.
5. **Authentication -> URL Configuration**: Site URL `https://memorisle.win`,
   redirect URLs `https://memorisle.win/**` and `http://localhost:5173/**`.
   Production uses `https://memorisle.com` and the same localhost entry.
6. Edge Function secrets and deploy, using the **dev** project ref:
   ```powershell
   npx supabase@latest link --project-ref <DEV_PROJECT_REF>
   npx supabase@latest secrets set GEMINI_API_KEY=<key> --project-ref <DEV_PROJECT_REF>
   npx supabase@latest secrets set APP_ORIGIN=https://memorisle.win --project-ref <DEV_PROJECT_REF>
   npx supabase@latest functions deploy --project-ref <DEV_PROJECT_REF>
   ```

Local shell against the dev database:
```powershell
Copy-Item .env.example .env.development.local
notepad .env.development.local   # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY for memorisle-dev
npm run dev                      # development mode loads .env.development.local
```

`.env.local` stays on the production project (it is gitignored). To build the
dev bundle locally: `npm run build -- --mode development`.

## Cloudflare Workers (static assets)

Memorisle is a Vite single-page app, so it deploys as a Worker with static
assets rather than as a Pages project. Two small config files make that work:

- `wrangler.jsonc` — Worker `memorisle`, assets from `./dist`, and
  `not_found_handling: "single-page-application"` so deep links such as
  `/reviews` resolve to `index.html` on a hard refresh.
- `wrangler.dev.jsonc` — the same thing with Worker name `memorisle-dev`. Keep
  the two files separate so a dev build can never deploy over production.

Create two projects from the same repository:

| Setting | Production project (`memorisle`) | Dev project (`memorisle-dev`) |
| --- | --- | --- |
| Production branch | `main` | `dev` |
| Build command | `npm run build` | `npm run build` |
| Deploy command | `npx wrangler deploy` | `npx wrangler deploy --config wrangler.dev.jsonc` |
| Preview command | `npx wrangler versions upload` | `npx wrangler versions upload --config wrangler.dev.jsonc` |
| Enable Preview builds | off until launch is stable | off |
| Protect with Cloudflare Access | off | off |
| Path | `/` | `/` |
| Root directory | `/` | `/` |
| `NODE_VERSION` | `22` | `22` |
| `VITE_SUPABASE_URL` | prod project URL | dev project URL |
| `VITE_SUPABASE_ANON_KEY` | prod publishable key | dev publishable key |
| `NOINDEX` | *(not set)* | `1` |
| Custom domain | `memorisle.com` | `memorisle.win` |

Notes that matter:

- `VITE_*` values are baked into the browser bundle at build time. They are
  public by design (the publishable key is safe in the client); still mark them
  **Encrypt** in the dashboard so they stay out of build logs. Never put the
  service-role key in a `VITE_` variable.
- `NOINDEX=1` is the dev-only switch. `scripts/noindex.mjs` runs after
  `vite build` and rewrites `dist/robots.txt` to `Disallow: /`, adds
  `X-Robots-Tag: noindex, nofollow` to `dist/_headers`, and flips the
  `<meta name="robots">` tag. Production never sets the flag, so
  `memorisle.com` stays indexable.
- **Do not add a root `404.html`.** With `not_found_handling:
  "single-page-application"`, Workers serves `index.html` for unmatched paths;
  a real `404.html` would take over and break deep links. The friendly 404 is
  the React route `path="*"` in `src/App.tsx`.
- `public/_headers` is copied into `dist/` and applied by Workers to asset
  responses. It sets the CSP, the security headers, and a one-year immutable
  cache for the hashed `/assets/*` files. `index.html`, `sw.js` and
  `manifest.webmanifest` stay revalidated so a deploy is picked up.
- `npx wrangler dev` serves `dist/` locally with the same `_headers` and SPA
  fallback, which is the quickest way to check a header change before pushing.
- The PWA service worker is production-only. After a deploy, hard-refresh once
  (or unregister the service worker) before judging whether the new bundle is
  live.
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
   Preview command can stay at its default, but turn **Enable Preview builds**
   off for now — each preview creates another Worker preview and is not needed
   to launch.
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
    `https://memorisle.win`.
14. Create the dev project the same way, but point it at the `dev` branch,
    name it `memorisle-dev`, use the dev Supabase values, add `NOINDEX=1`,
    change the deploy command to
    `npx wrangler deploy --config wrangler.dev.jsonc`, and attach
    `memorisle.win`.
15. Smoke test both origins: `/`, `/login`, sign-in, upload a PDF, open an
    island, take a quiz, refresh `/reviews` directly (SPA fallback), visit a
    nonsense path (the lost-panda 404), then check DevTools for CSP or CORS
    errors.
16. On the dev origin only, confirm `https://memorisle.win/robots.txt` says
    `Disallow: /` and the response carries `X-Robots-Tag: noindex`. On
    production, confirm `robots.txt` still says `Allow: /`.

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

1. Apply new migrations to the dev database.
2. Push to `dev`; wait for the dev Worker build.
3. Verify on `https://memorisle.win`: sign in, upload or open an island, take a
   quiz, open **Reviews**, refill energy with gems, check the browser console
   for CSP/CORS errors, and confirm the 404 page still appears on a nonsense
   path.
4. Merge `dev` into `main`; apply the same migrations to production.
5. Wait for the production Worker build and repeat the smoke test on
   `https://memorisle.com`.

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
- `memorisle.com` and `memorisle.win`: annual registrar fees only, already paid.
- Gemini: usage-based; dev testing consumes the same API key quota.
