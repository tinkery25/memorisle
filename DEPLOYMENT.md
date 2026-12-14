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
| Cloudflare Pages project | - | `memorisle-dev` | `memorisle` |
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

## Cloudflare Pages

Cloudflare Pages gives every branch a free preview URL, so a separate dev
domain is **not required**. Since `memorisle.win` is already purchased, use it
for a stable dev origin; custom domains on Pages cost nothing extra.

Create two Pages projects from the same repository:

| Setting | Production project (`memorisle`) | Dev project (`memorisle-dev`) |
| --- | --- | --- |
| Production branch | `main` | `dev` |
| Framework preset | None | None |
| Build command | `npm run build` | `npm run build` |
| Build output directory | `dist` | `dist` |
| Root directory | `/` | `/` |
| Build variable | `NODE_VERSION=22` | `NODE_VERSION=22` |
| `VITE_SUPABASE_URL` | prod project URL | dev project URL |
| `VITE_SUPABASE_ANON_KEY` | prod publishable key | dev publishable key |
| Custom domain | `memorisle.com` | `memorisle.win` |

Vite 7 needs Node 20.19+ or 22.12+, so pin `NODE_VERSION=22` rather than
trusting the platform default.

- Add the environment variables under **Settings -> Environment variables** for
  both **Production** and **Preview**.
- Attach each custom domain under **Custom domains** and accept the CNAME
  Cloudflare offers. If the domain is registered with Cloudflare, DNS is
  already in the right account.
- Deep links such as `/reviews` work without a `_redirects` file: Pages falls
  back to the root `index.html` when no asset or top-level `404.html` matches.
  Do not add a root `404.html`, or that fallback stops.
- `public/_headers` is copied into `dist/` and applied by Pages. Its CSP allows
  `https://*.supabase.co`, so it works for both projects without edits.
- The PWA service worker is production-only. After a deploy, hard-refresh once
  (or unregister the service worker) before judging whether the new bundle is
  live.

### First deploy, click by click

1. Push `main` (already done): `git push origin main`.
2. Cloudflare dashboard -> **Workers & Pages** -> **Create** -> **Pages** ->
   **Connect to Git**. Authorise GitHub and pick `tinkery25/memorisle`.
3. Project name `memorisle`; production branch `main`.
4. Build command `npm run build`; output `dist`; framework preset **None**;
   root `/`.
5. **Environment variables** (Production): `NODE_VERSION=22`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Copy the two values from
   `.env.local` — they are public build-time values, but never paste the
   service-role key.
6. **Save and Deploy**. The first build takes about two minutes.
7. Open the `*.pages.dev` URL and check that the app boots and sign-in works.
8. **Custom domains** -> **Set up a custom domain** -> `memorisle.com`. If the
   zone is on Cloudflare, the CNAME and certificate are created automatically;
   otherwise add the site to Cloudflare first and point the registrar's
   nameservers at it.
9. Add `www.memorisle.com` as a second custom domain, then create a
   **Redirect Rule** (`www.memorisle.com/*` -> `https://memorisle.com/$1`, 301)
   so the canonical origin matches `APP_ORIGIN`.
10. Supabase -> **Authentication -> URL Configuration**: Site URL
    `https://memorisle.com`, redirect URLs `https://memorisle.com/**` and
    `http://localhost:5173/**`. Repeat on the dev project with
    `https://memorisle.win`.
11. Smoke test: `/`, `/login`, sign-in, upload a PDF, open an island, take a
    quiz, refresh `/reviews` directly (SPA fallback), then check DevTools for
    CSP or CORS errors.

## Deploy routine

1. Apply new migrations to the dev database.
2. Push to `dev`; wait for the dev Pages deployment.
3. Verify on `https://memorisle.win`: sign in, upload or open an island, take a
   quiz, open **Reviews**, refill energy with gems, check the browser console
   for CSP/CORS errors.
4. Merge `dev` into `main`; apply the same migrations to production.
5. Wait for the production Pages deployment and repeat the smoke test on
   `https://memorisle.com`.

Rollback: Cloudflare keeps previous deployments (**Deployments -> ... ->
Rollback**). Database changes are forward-only; Supabase free projects do not
include point-in-time recovery, so keep destructive changes behind a new
migration and take a manual backup before risky ones.

## Costs

- Cloudflare Pages: free for this workload, including custom domains and HTTPS.
- Supabase: two free projects fit the free plan. Database branching and
  point-in-time recovery are paid (Pro, about $25/month).
- `memorisle.com` and `memorisle.win`: annual registrar fees only, already paid.
- Gemini: usage-based; dev testing consumes the same API key quota.
