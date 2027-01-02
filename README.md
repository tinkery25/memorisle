# Memorisle

Turn PDFs and handwritten notes into adaptive study islands: AI-generated quizzes, spaced review, daily quests, streak freezes, XP, gems, energy and a daily goal - packaged as an installable PWA.

This folder is a cleaned-up, runnable copy of [`bonifidestud/QuizForge`](https://github.com/bonifidestud/QuizForge). The original was a Replit pnpm workspace; this version has been flattened to a single Vite app, de-Replit'd (no `PORT`/`BASE_PATH` requirement, no Replit plugins, no pnpm), and extended with a real web app manifest + service worker.

---

## Stack

| Layer | Technology |
| --- | --- |
| Client | React 19, Vite 7, TypeScript, Tailwind CSS 4, React Router, TanStack Query, Framer Motion |
| UI | shadcn/ui (Radix), lucide-react, Recharts |
| Backend | Supabase (Postgres + RLS, Auth email-code OTP + Google, private Storage) |
| Server logic | Supabase Edge Functions (Deno) |
| AI | Google Gemini (`gemini-3.5-flash-lite` for text, `gemini-3.5-flash` for PDF/image) for extraction, zone generation and quiz generation |
| PWA | `vite-plugin-pwa` + Workbox (auto-update service worker) |

The island path and review scheduling are transparent local heuristics. They are **not** a reproduction of Duolingo's server-side Birdbrain ranker.

---

## Prerequisites

- **Node.js 20+** (tested on 24.11) and npm 10+
- A **Supabase** project (free tier is enough) — cloud, or local via Docker
- A **Gemini API key** for AI features
- Optional: Supabase CLI (`npx supabase@latest ...` works without a global install), Docker Desktop for the local Supabase stack

---

## API keys — the complete list

| Variable | Required | Exact location | Purpose | Where to get it |
| --- | --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | `C:\Users\Tribal Chief\Documents\Memorisle\.env.local` | Supabase API base URL used by the browser | Supabase Dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | `C:\Users\Tribal Chief\Documents\Memorisle\.env.local` | Public browser key; RLS still applies | Same page → anon / publishable key |
| `VITE_GOOGLE_CLIENT_ID` | For Google sign-in | `.env.local`, plus Cloudflare Workers Builds variables for `memorisle` and `memorisle-dev` | Public Google OAuth **Web client ID**; the login page starts the Google authorization-code flow on your own origin with it | Google Cloud → Credentials → OAuth 2.0 Client IDs → Web client |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | For Google sign-in | Supabase Edge Function secrets (never `VITE_*`) | Used by the `google-signin` function to exchange the Google code for an ID token | Same Google OAuth client |
| `GEMINI_API_KEY` | Yes for AI | Local: `C:\Users\Tribal Chief\Documents\Memorisle\supabase\.env` — Deployed: `npx supabase secrets set GEMINI_API_KEY=...` | PDF/image extraction, zone generation, quiz generation | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | Optional | `supabase/.env` (or Supabase secret) | Override the text model | Defaults to `gemini-3.5-flash-lite` |
| `GEMINI_VISION_MODEL` | Optional | `supabase/.env` (or Supabase secret) | Override the PDF/image model | Defaults to `gemini-3.5-flash` |
| `SUPABASE_URL` | Auto | Injected by the Edge runtime | Used inside functions to create a client | No action |
| `SUPABASE_ANON_KEY` | Auto | Injected by the Edge runtime | Used inside functions to verify the caller | No action |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto for two functions | Injected by the Edge runtime | Used only by `zone-quiz` (persist a generated quiz) and `delete-account` (remove Storage objects); never expose it to the browser | No action |
| `APP_ORIGIN` | Recommended | `supabase/.env` or a Supabase secret | Exact browser origin allowed by the functions' CORS responses. Defaults to `http://localhost:5173` | Your deployed site origin |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | No | Not wired | Future billing only | Stripe Dashboard |
| Google OAuth client ID/secret | For Google sign-in | Supabase Dashboard → Authentication → Providers, plus Edge Function secrets `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | The provider lets Supabase trust the ID token; the function secrets exchange the code | Google Cloud Console |
| SMTP credentials | Only for emailed links/codes | Supabase Dashboard → Authentication → Emails → SMTP | Delivers confirmation and sign-in-code emails to real users | Your email provider — **not** Office 365 SMTP, see [SMTP](#smtp-and-office-365) |

**Rules**

- Only `VITE_*` variables may go in `.env.local`; Vite inlines them into the browser bundle.
- Never put `GEMINI_API_KEY`, service-role keys or Stripe secrets in `.env.local` or any `VITE_*` name.
- `.env.local` and `supabase/.env` are git-ignored.

**CLI-only credentials** (never shipped to the app): `SUPABASE_ACCESS_TOKEN` if you authenticate the CLI with a token instead of `npx supabase login`, and `CLOUDFLARE_API_TOKEN` only if you deploy from CI.

---

## Run it locally — cloud Supabase (recommended first run)

### 1. Install dependencies

```powershell
cd "C:\Users\Tribal Chief\Documents\Memorisle"
npm install
```

### 2. Create the Supabase project

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor** and run, in order:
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

   This creates the tables, RLS policies, the auth-profile trigger, the private `documents` storage bucket, the atomic quiz-attempt function and the `delete_account()` RPC. **003 is required on newer Supabase projects**: it grants the `authenticated` role table privileges. Without it every page fails with `permission denied for table …` even though the RLS policies look correct. **004's browser-callable RPC is superseded by 007**: the profile page now deletes accounts through the `delete-account` function so Storage is cleaned up too. **005 adds the daily loop**: the `study_days` and `daily_quests` tables, streak-freeze purchases, the local-date helper, and the updated `submit_quiz_attempt` that makes reviews free of energy, refunds energy on a perfect first run, and advances daily quests. **006 adds `display_name`**, which powers the onboarding "What should we call you?" question and the initials in the avatar. **007 is required before deploying the current functions**: it adds per-user AI quotas, moves progression writes behind definer RPCs, strips the quiz answer key from client reads, and narrows the table grants created by 003. **008 adds the gem energy refill**: `refill_energy_with_gems()` is the only writer that can spend gems for energy, and it enforces the 40-gem price and the once-per-local-day cap. **009 renames the internal identifiers that still carried the old app name** (`handle_new_memorisle_user`, `memorisle_local_date`) without touching data; the auth trigger keeps its original name because renaming it requires ownership of `auth.users`, which the SQL editor role does not have. **010 restricts the private `documents` bucket** to PDF, JPEG, PNG, WebP, HEIC and HEIF with a 50 MB cap, matching the upload page's magic-byte checks. **011 adds indexes** for the bulk zone/review lookups used by the dashboard and island functions (performance only; safe to re-run). **012 changes energy:** every first attempt on a zone now costs one energy point even with a 10/10 score (the perfect-run refund added in 005/007 is removed); reviews and repeat practice remain free. **013 hardens the auth trigger**: if an email was ever deleted straight from the Auth dashboard, its leftover `public.users` row no longer blocks that email from signing up again (the stale row is removed when the new Auth user is created). **014 makes quiz saves append-only** so concurrent generations cannot delete a quiz another tab is taking. **015 stops review/practice farming**: repeat attempts award no XP or gems, plus DB validation mirrors and a SQL-aggregated heatmap. **016 adds instant answer feedback**: `check_quiz_answer()` records the first selected option per question (repeat/probe calls return the same recorded result) and `submit_quiz_attempt()` scores from those recorded answers, falling back to submitted answers only for questions never checked; the `quiz_answer_checks` table has RLS and is cleared when the attempt is submitted, so practice retries start fresh. **017 adds a six-hour attempt window**: rows older than 6 hours are expired; `check_quiz_answer()` deletes expired rows for that `(user, quiz)` before recording and `submit_quiz_attempt()` ignores expired rows, while submit still clears both fresh and expired rows. **018 makes energy limit rewards, never learning**: first attempts at/above 70% are free passes with full XP/gems (even at 0 energy), below-threshold first attempts cost 1 energy when available, and at 0 energy below-threshold first attempts become zero-energy practice (50% XP, 0 quiz gems) without blocking mastery/unlocks/streak/quests; `get_quiz_access()` previews the rule, `record_practice_start()` records the practice start once per user/zone/day, and `product_events` stores the four tuning events (`energy_hit_zero`, `practice_started_at_zero`, `returned_within_24h`, `quiz_score_bucket`).

### 3. Configure email-code sign-in (and Google)

The app has one passwordless door: enter an email, receive a 6-digit code. New emails create an account and go through onboarding; existing emails sign straight back in. The same screen has **Continue with Google** for OAuth sign-in.

In **Authentication → Providers → Email**:

- Enable **Email**.
- Enable **Enable magic links and email OTP** and set **Email OTP length** to `6`.
- **Confirm email** must be **off**. With it on, Supabase treats the first code request for a new email as a sign-up and sends the **Confirm signup** link email (no code) — only the second request sends the code. With it off, the first request sends the Magic Link template with `{{ .Token }}` straight away; verifying the code still proves the address belongs to the learner.

In **Authentication → Email Templates → Magic Link**, set the **Subject heading** to `Your Memorisle sign-in code` and replace the body with [`supabase/templates/magic-link.html`](supabase/templates/magic-link.html). It must include `{{ .Token }}`; without it Supabase sends a link but no code.

**Before launch, in Authentication → Settings:**

- Set a **Rate limit** for token verifications and email sends. These limits are enforced by Supabase Auth, not by the browser.
- **Do not enable CAPTCHA yet.** The client does not send a `captchaToken`, so Supabase will reject requests until a widget is wired in. Use the Auth rate limits for launch.
- Set the **Site URL** to the exact production origin and keep localhost in the redirect list while developing.
- Add a real SMTP provider under **Authentication → Emails → SMTP** so codes reach real users (Resend: host `smtp.resend.com`, port `465` or `587`, username `resend`, password = API key, sender on a verified domain). Supabase's built-in mailer only reaches project team members.

**Continue with Google** runs on your own origin, so Google's account chooser says "Choose an account to continue to memorisle.com" instead of the Supabase project URL:

1. Google Cloud Console → **APIs & Services → OAuth consent screen**: set the app name to Memorisle, add `memorisle.com` as an authorized domain, and publish the app (or keep it in Testing and add your Google account as a test user).
2. Create an **OAuth client ID** of type **Web application**. In **Authorized redirect URIs** add `https://memorisle.com/login`, `https://dev.staging.memorisle.com/login` (dev site) and `http://localhost:5173/login` (local work); add `https://memorisle.com` and `https://dev.staging.memorisle.com` as **Authorized JavaScript origins**. Copy the Client ID and Client Secret.
3. Supabase → **Authentication → Providers → Google**: enable Google and paste the Client ID (Supabase must trust the ID token issued for that client). The Client Secret can be pasted there too, but the built-in Supabase OAuth redirect is not used.
4. Add the same public **Client ID** as `VITE_GOOGLE_CLIENT_ID` in `.env.local` and in the Cloudflare Workers Builds variables for `memorisle` and `memorisle-dev`, then redeploy.
5. Set the Edge Function secrets and deploy the exchange function:
   ```powershell
   npx supabase@latest secrets set GOOGLE_CLIENT_ID=<client id> GOOGLE_CLIENT_SECRET=<client secret> --project-ref <PROJECT_REF>
   npx supabase@latest functions deploy google-signin --project-ref <PROJECT_REF>
   ```
   `supabase/config.jsonc` marks `google-signin` as `verify_jwt = false` because the learner is not signed in yet. To allow extra origins (for example the dev host), also set `GOOGLE_ALLOWED_ORIGINS=https://dev.staging.memorisle.com,http://localhost:5173`.
6. Click **Continue with Google** on `/login`: the browser goes to Google with `redirect_uri = https://memorisle.com/login`, PKCE, a random state and the SHA-256 hex digest of a random nonce; Google returns a one-time code to `/login`; the page sends it to `google-signin`, gets the ID token back and calls `supabase.auth.signInWithIdToken` (with the raw nonce, which Supabase hashes) to create the session. New accounts land on onboarding, returning ones on the dashboard.

> **How this differs from Supabase's built-in Google OAuth**
> `signInWithOAuth` always redirects through `https://<PROJECT_REF>.supabase.co/auth/v1/callback`, and Google displays that callback hostname. The code-exchange flow above keeps the redirect on `memorisle.com`, which is why the chooser shows your domain. Supabase's alternative is the paid Custom Domains add-on, which shows a subdomain such as `auth.memorisle.com`.

In **Authentication → URL Configuration**, set:

- **Site URL:** `https://your-domain.example` (production) or `http://localhost:5173` (local)
- **Redirect URLs:** add `https://your-domain.example/**` and `http://localhost:5173/**`, plus `https://www.your-domain.example/**` only if you actually serve `www`.

#### SMTP and Office 365

Supabase's built-in mailer only delivers to members of your Supabase project. To reach real users, configure **Authentication → Emails → SMTP**.

**Microsoft 365 / Outlook SMTP does not work reliably for Supabase's Magic Link emails.** It fails with a `504`, `502 5.3.3 Command not implemented`, or `Error sending magic link email`, even when the mailbox password and SMTP AUTH are correct. The same account often succeeds for the *Confirm sign-up* template, because Supabase's mailer composes the two messages differently ([supabase/supabase#34425](https://github.com/supabase/supabase/issues/34425)). This is a Supabase/GoTrue limitation, not a wrong password.

Recommended fix: use a transactional provider — **Resend, Brevo, Postmark, SendGrid, Mailgun, SMTP2GO** — with host/port `smtp.<provider>.com:587` and the provider's SMTP key as the password.

If you must keep Microsoft 365:

1. In Microsoft 365 admin → **Settings → Mail flow → Turn off SMTP AUTH protocol for your organization**: make sure this is **off** (i.e. SMTP AUTH allowed).
2. Enable **Turn on use of legacy TLS clients** for the mailbox.
3. Use `smtp-legacy.office365.com`, port `587`, and the mailbox's full address as the username.
4. Exclude the mailbox from MFA / Conditional Access policies that block legacy authentication.

Even then, the *Magic Link* template may still fail. Password sign-in does not depend on it; the **Confirm sign-up** template usually works with Microsoft 365.

> **Fastest reliable setup:** add a real SMTP provider (Resend is already wired) before inviting anyone else. The email-code path depends on it.

### 4. Fill the browser environment

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Set:

```dotenv
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY
```

Restart the dev server after changing `.env.local`.

### 5. Deploy the Edge Functions and the Gemini secret

```powershell
npx supabase@latest login
npx supabase@latest link --project-ref YOUR-PROJECT-REF
npx supabase@latest secrets set GEMINI_API_KEY=YOUR_GEMINI_KEY --project-ref YOUR-PROJECT-REF
npx supabase@latest secrets set APP_ORIGIN=https://YOUR-SITE-ORIGIN --project-ref YOUR-PROJECT-REF
npx supabase@latest functions deploy --project-ref YOUR-PROJECT-REF
```

`functions deploy` with no function name deploys everything under `supabase/functions/`.

### 6. Start the app

```powershell
npm run dev
```

Open **http://localhost:5173**, choose **Start free** or **Sign in** (both open the same page), then either click **Continue with Google** or enter your email and press **Continue with Email**, and type the 6-digit code from the inbox (check spam the first time). Then:

1. **Set your rhythm** — a first-run card asks what to call you, then a daily minute goal and reminder time, and stores your device timezone.
2. **Land on a welcome, not a dashboard** — once per browser session the app opens an intro with your greeting, the day's route, and one action. It waits for you: press **Open my map** to continue, so the first screen is never a flash you missed. Signing in is a sequence, not a spinner: the gold button becomes an ink track, a pencil traces the route to a lock, the lock opens, and a check stamps the page before your map appears. Every other action that waits on the network uses the same track-and-stamp language, and a short haptic tick fires where the device supports it.
3. **Upload** up to six photos of a chapter at once (they are read in order), or one PDF. The upload box states the limits; a single photo still works for a single page.
4. Review/edit the extracted text.
5. Generate zones, open a zone and take the quiz.
6. Return to the map to see XP, gems, your seven-day streak strip, today's three quests, and the next due review.

If the uploaded document already contains multiple-choice questions (past papers, question banks, textbook exercises), Memorisle keeps the original question, options and marked answer, then explains why that answer is correct. Documents without questions are turned into new questions from the notes.

Answer options are shuffled every time a quiz is shown. The answer key stays on the server and is revealed with the per-question review after you submit, so the network response cannot give the answers away in advance. The server scores by option text, not by letter.

### The daily loop

- **Streaks use your local day.** Your timezone is saved with your profile, so a late-night session counts for that day instead of rolling over at UTC midnight.
- **Energy limits rewards, never learning.** A first attempt scoring 70% or higher is a free pass with full XP and gems (0 energy, even at zero energy); a below-70% first attempt costs 1 energy when energy is available. At zero energy, a below-70% first attempt becomes practice (50% XP, no quiz gems) while keeping mastery, unlocks, streak and quest progress. Reviews and repeat practice stay free with 0 XP/0 quiz gems. The zero-energy screen offers **Start quiz**, **Refill 40 gems**, and **Not now**. The dashboard previews the queue and links to **Reviews**, where every due zone is grouped by island.
- **Gems can refill energy.** If you are below 5 energy, **Refill to full** on the profile page or in the sidebar spends 40 gems. It can be used once per local day and is refused by the server when you are already full, short on gems, or have already refilled today.
- **Streak freezes are real.** Buy one for 50 gems on the profile page (hold up to two). If you miss a single day, it is spent automatically and your streak continues; longer gaps still reset.
- **Three daily quests** pay gems: finish a quiz, score 80%+, and clear a review. Claim them from the dashboard.
- **Instant per-question feedback.** Pick an option and press **Check**: the button shows an optimistic "Checking" state, then a bottom sheet springs up green for right or red for wrong with the correct answer and explanation. Pippin reacts with poses that keep one persistent actor mounted: `idle` at rest, `lightbulb` while checking, `celebration` on right, `reassure` with a warm code-drawn glow on wrong (then springs back to `idle`) and `tired` on a low finish. All eight non-explorer poses draw from shared-anchor WebP pose atlases (`npm run atlas:pippin`, 10 fps, one shared ticker): `idle`, `welcome`, `study`, `streak`, `celebration`, `lightbulb`, `reassure`, `tired`; no Lottie runtime ships. Frames composite off-screen before an atomic copy onto the visible canvas (a failed draw keeps the previous frame and reloads the texture), once poses can replay on an in-view timer or tap, and onboarding uses `welcome → welcome → study → streak → celebration`. There are optional Web Audio blips behind a mute toggle, haptics on supported phones, a spring progress bar, a combo pill after two correct answers in a row, and an XP count-up before the result screen. First answers are recorded server-side, so probing options cannot improve the score.
- **Every finished quiz ends in a celebration** with accuracy, best combo, level-up and streak banners.

Digital PDFs are read in the browser, so a 200-page textbook uploads without sending the whole file to Gemini. Scanned PDFs are rendered page by page in the browser and read by the vision model, so image-only PDFs work too. Use **Sign out** in the sidebar or on the profile page; **Delete account** at the bottom of the profile removes your islands, attempts and uploaded documents.

---

## Run it locally — fully offline Supabase stack

Use this if you do not want a cloud project. Docker Desktop must be running.

```powershell
cd "C:\Users\Tribal Chief\Documents\Memorisle"

# 1. Start Postgres, Auth, Storage, Studio and Inbucket
npx supabase@latest start

# 2. Apply the migrations
npx supabase@latest db reset

# 3. Serve the Edge Functions with the local Gemini secret
npx supabase@latest functions serve --env-file supabase/.env
```

`supabase start` prints the local `API URL` and `anon key`. Put them in `.env.local`:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<anon key printed by supabase start>
```

Useful local URLs:

- App: http://localhost:5173
- Supabase Studio: http://127.0.0.1:54323
- Email inbox (Inbucket) — read the 6-digit code or confirmation link here: http://127.0.0.1:54324

The local stack is configured by `supabase/config.jsonc` (site URL `http://localhost:5173`, email confirmations on, 6-character minimum password, 50 MiB storage limit).

---

## PWA: build, preview and install

The service worker is disabled in `npm run dev` on purpose. Test installability against a production build:

```powershell
npm run build
npm run preview
```

Open **http://localhost:4173**, then:

- Chrome/Edge: **Install app** in the address bar.
- DevTools → **Application → Manifest** and **Service Workers** to confirm both are registered.
- Lighthouse → **Installable** / **PWA** checks.

What is cached: the app shell, JS/CSS, icons and Google Fonts. Supabase and Gemini requests are always live network calls, so data is never stale. `registerType: 'autoUpdate'` activates a new service worker on the next load.

Deploying: `npm run build` writes `dist/`. The documented target is Cloudflare Workers with static assets (`wrangler.jsonc` holds the Worker name, asset directory and SPA fallback), and the same `dist/` works on Netlify or Vercel as a plain static site. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the host's environment settings. Production (`main`) is `https://memorisle.com`; the dev site (`dev`, built with `wrangler.dev.jsonc` and `NOINDEX=1`) is `https://dev.staging.memorisle.com`. The dev/prod branch, Supabase project, noindex flag and custom-domain setup is in [`DEPLOYMENT.md`](DEPLOYMENT.md).

---

## Island visuals

Memorisle uses the **Field Atlas** design language: warm paper, ink rules, a deep-green action colour, rust for rewards and urgency, a serif display voice and monospaced field labels. Cards are hairline-framed slips rather than stacked, shadowed panels; the three daily quests share one ruled checklist and a drawn three-stop route sits above it. The home screen leads with the day's next action, then quiet stat line, then the map.

The dashboard is an **archipelago**: each set of notes becomes a floating island with its own theme (meadow, desert, frost, ember, moss, amethyst or amber), linked by swaying rope bridges. Progress, review-due badges and 0-3 star ratings sit over the island art. Inside an island, the zone list becomes a **trail**: a dotted path across the island's sky, with each zone on its own tiny islet. Locked stops, mastery stars and review-due dots use the same colours as the rest of the app.

On phones the layout is single-column with a floating bottom tab bar (Today, New, You), safe-area padding for notched screens, and no horizontal overflow. Pinch-zoom is locked, and the tab bar stays fixed to the bottom of the viewport while scrolling; only in browsers that ignore zoom locking is it re-anchored to the visual viewport. The header avatar shows your initials (from the name you give during onboarding) and is a second shortcut to your profile. Screen readers still hear the full destinations (Overview, New island, Profile).

Everything is inline SVG (`src/components/island-art.tsx`), so there are no image downloads and the art scales cleanly. Motion (island bob, clouds, rope sway, current-node pulse) is automatically disabled for `prefers-reduced-motion`.

**Design lab:** with the dev server running, open <http://localhost:5173/preview.html> to see the archipelago, a sample island hero and the zone trail in isolation, with no Supabase login. It is a dev-only entry and is not included in the production build.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 (`PORT=...` to override) |
| `npm run build` | Typecheck, then production build into `dist/` with manifest + service worker |
| `npm run preview` | Serve `dist/` on port 4173 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:functions` | 14 deterministic function tests: quiz validation, dashboard aggregation (Node test runner) |
| `npm run atlas:pippin` | Rebuild Pippin pose atlases + `src/lib/pose-atlas.ts` from `scripts/pippin-atlas/clips/*.json` (Python 3 + Pillow/numpy + ffmpeg or imageio-ffmpeg); add a clip with a new JSON config. `python scripts/pippin-atlas/make_acceptance.py 2` regenerates the untracked batch-2 contact sheets and report |
| `npm run test:db` | Postgres function tests for migrations 016/017 (repeat calls, option probing, submit consistency, RLS, six-hour attempt window; applies migrations and re-applies the newest twice in a disposable Docker container) |
| `npm run test:unit` | Node unit tests: answer shuffling, motion helpers, quiz feedback helpers, pose frame math + cross-fade + shared ticker, role/call-site inventory, reviews, energy, uploads, explorer engine |
| `npm run test:e2e` | Playwright smoke + quiz feedback + pose atlas/replay/stability tests (`npx playwright install chromium` once); pose atlas suite runs once at 390x844 and desktop (one visible pose, 0 long tasks, anchor drift ≤1px, 10s ambient loops, 60s welcome-back streak blank-frame guard, landing CTA in-view replay + tap restart) |

---

## Project layout

```
Memorisle/
├─ public/                     # PWA icons, favicon, robots.txt, llms.txt, _headers
├─ scripts/
│  ├─ prerender.mjs            # static HTML for /, /about, /privacy, /terms + sitemap
│  ├─ noindex.mjs              # dev-only NOINDEX=1 build switch
│  └─ cleanup-orphaned-storage.mjs  # removes uploads of accounts deleted outside the app
├─ src/
│  ├─ public/                  # landing, about, privacy, terms, metadata, SSR entry
│  ├─ pages/                   # login, dashboard, upload, review, island, quiz, profile
│  ├─ components/
│  │  ├─ brand.tsx             # Pippin tile + swash Memorisle wordmark lockup
│  │  ├─ island-art.tsx        # SVG islands, rope bridge, stars
│  │  ├─ island-archipelago.tsx # dashboard floating-island map
│  │  ├─ zone-trail.tsx        # responsive zone path (board / stack)
│  │  └─ ...                   # app shell + shadcn/ui primitives
│  ├─ hooks/use-memorisle.ts   # TanStack Query wrappers
│  ├─ lib/
│  │  ├─ api.ts                # Edge Function client
│  │  ├─ auth.tsx              # Supabase email-OTP + Google session
│  │  ├─ island-theme.ts       # palettes, theme assignment, star maths
│  │  ├─ supabase.ts           # browser client (null when unconfigured)
│  │  └─ types.ts              # shared API types
│  ├─ preview.tsx              # dev-only design lab entry
│  └─ index.css                # design tokens (Tailwind 4)
├─ worker/index.js             # app-shell routing, legacy 301s, real 404s
├─ preview.html                # dev-only /preview.html page
├─ supabase/
│  ├─ config.jsonc             # local stack configuration
│  ├─ migrations/              # 001 schema + RLS … 012 energy rule
│  ├─ templates/               # magic-link.html (contains {{ .Token }})
│  └─ functions/               # Deno Edge Functions + shared helpers
├─ .env.example                # copy to .env.local
├─ index.html                  # PWA meta + fonts + public SEO block
├─ wrangler.jsonc              # production Worker (assets + worker/index.js)
├─ wrangler.dev.jsonc          # dev Worker, NOINDEX build
└─ vite.config.ts              # React, Tailwind, PWA/Workbox config
```

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Failed to send a request to the Edge Function` | The function answered without the allowed `Access-Control-Allow-Origin`, so the browser rejected it (or the function is not deployed). Set `APP_ORIGIN` to the exact site origin, then redeploy with `npx supabase functions deploy --project-ref YOUR-PROJECT-REF`. Functions must return data through `jsonResponse()` from `_shared/cors.ts`. |
| “We could not load this view.” / `permission denied for table …` | The tables have no grants for the `authenticated` role. Run `supabase/migrations/003_grants.sql` in the Supabase SQL Editor, then press **Try again**. The message under the error now names the exact table. |
| Login page says “Supabase setup required” | `.env.local` is missing/blank or the dev server was not restarted |
| `Invalid login credentials` | Wrong email/password, or the account was created with a code and has no password yet. Use **Email me a 6-digit code** to get in, then keep using codes for that account. |
| `Email not confirmed` on password sign-in | Confirm the address first. The **Email me a 6-digit code** button confirms it and signs you in. Or turn off **Confirm email** in Supabase → Authentication → Providers → Email. |
| “We could not send that code” / `Error sending magic link email` | See [SMTP and Office 365](#smtp-and-office-365). Supabase's built-in mailer only delivers to project team members; Microsoft 365 SMTP is also known to reject the Magic Link template. Use Resend/Brevo/Postmark/SendGrid, or switch **Confirm email** off and use a password. The app shows a short, neutral message; the detailed cause is in the function and Supabase Auth logs. |
| SMTP sends `504` or `502 5.3.3 Command not implemented` with Office 365 | Known Supabase/GoTrue + Microsoft incompatibility ([#34425](https://github.com/supabase/supabase/issues/34425)). Your password is not wrong. Use another provider, or try `smtp-legacy.office365.com:587` with legacy TLS and SMTP AUTH enabled. |
| Email arrives but there is no 6-digit code | Add `{{ .Token }}` to **Authentication → Email Templates → Magic Link** (paste `supabase/templates/magic-link.html`). |
| “No account found for that email” | The project has sign-ups disabled or the email is new and you picked **Sign in**. Choose **Create account** instead. |
| Code says invalid or expired | Codes live for 1 hour and are single-use. Press **Resend code**; only the newest code works. |
| Magic link fallback opens `127.0.0.1:3000` | Set the Supabase **Site URL** and redirect URLs to `http://localhost:5173` |
| `401 Authentication is required` from a function | You are signed out, or the function was deployed with JWT verification while the request had no session |
| `GEMINI_API_KEY is not configured` | Add it to `supabase/.env` (local) or `supabase secrets set` (deployed) |
| Gemini `404 model not found` / "no longer available to new users" | Google retired that model for your API key. The app defaults to `gemini-3.5-flash-lite` (text) and `gemini-3.5-flash` (vision); set `GEMINI_MODEL` / `GEMINI_VISION_MODEL` to a model your key lists |
| `Function failed to start (BOOT_ERROR)` | A shared file under `supabase/functions/_shared/` has a syntax or import error. Run `npx supabase functions deploy` again after fixing it; every function that imports the file fails together |
| `Gemini stopped early (MAX_TOKENS)` | The model hit its output ceiling. Split very large documents into smaller islands or switch to a model with a larger output limit |
| Gemini `429` / “rate limit” while mapping zones | The function retries twice automatically. If it still fails, wait a minute and press **Try again**; nothing is lost because your reviewed notes are already saved |
| Upload fails on large files | Storage bucket limit is 50 MiB; increase it in Supabase Storage settings |
| PWA manifest/service worker missing | They are production-only: use `npm run build && npm run preview` |
| Energy stayed at 0 after the timer | The `profile` and `dashboard` functions heal accrued energy on read and the open tab calls `energy-refill` at zero. If it still stalls, redeploy those two functions and confirm `002_atomic_quiz_attempts.sql` was applied after `001` |
| Several photos became separate islands | Choose the **Images** tab and select all pages in one picker; up to six images are read as one ordered island. One PDF per upload |

---

## Known gaps vs. the full spec

- Passwordless email-code auth (new emails create an account on first verification) and a Google authorization-code sign-in that runs on the app's own origin (`google-signin` Edge Function + `signInWithIdToken`); Apple is intentionally not shown yet.
- The Google button needs the Google provider enabled in Supabase (see setup); until then it explains that Google sign-in is not switched on.
- No password screens or password-reset email: the 6-digit email code is the only email path.
- No billing/paywall code (Stripe variables are placeholders).
- No "out of energy" modal inside the quiz screen; gem refill lives on the profile page and in the sidebar, and energy is enforced server-side when the attempt is submitted.
- Offline support caches the shell, not quiz data.
- Playwright covers the public entry points plus the mocked quiz feedback flow (right/wrong sheet, retry-once failure, combo, XP count-up); authenticated upload and real Gemini calls are not automated yet.

These are deliberate stopping points for the first runnable slice, not hidden behavior.
