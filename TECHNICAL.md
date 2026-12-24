# Memorisle — Technical Notes

This document describes how the code in this folder actually works. It replaces the original Replit-workspace notes; paths and commands below match the flattened single-app layout.

## 1. Architecture

```text
Browser (React 19 + Vite + React Router + TanStack Query)
  │  Supabase Auth session
  │  direct private Storage upload
  │  typed supabase.functions.invoke() wrappers
  ▼  bearer token
Supabase Edge Functions (Deno)
  │  authenticated product reads/writes
  │  OCR, PDF extraction, zone generation, quiz generation
  │  gamification, streaks, energy, spaced repetition
  ▼
Supabase Postgres + RLS / private Storage
  │
  └─ Gemini (server-side only)
```

There is deliberately no Express API, local PostgreSQL path, Drizzle ORM, OpenAPI contract, or deterministic demo user. If Supabase is not configured, the browser shows the setup/auth path instead of silently using fake data.

The client also ships a PWA manifest and a Workbox service worker (`vite-plugin-pwa`). Only static assets and web fonts are precached; every navigation and all Supabase/Gemini traffic go to the network so the Worker can answer with the right HTML and status code.

### Request budget and caching

- TanStack Query owns one in-memory cache (`staleTime` 60 s, `gcTime` 30 min, `refetchOnWindowFocus: false`). Switching screens or returning to a browser tab reuses cached dashboard/profile/review data instead of calling an Edge Function again; mutations invalidate only the keys they change, and a quiz attempt writes the returned profile straight into the cache.
- `AuthProvider` clears that cache only when the signed-in account actually changes (or signs out). Supabase re-emits `SIGNED_IN` every time a hidden tab becomes visible and `TOKEN_REFRESHED` on token rotation; those events used to clear the cache and made every app/tab switch look like a refresh.
- Edge Functions verify the access token with `getClaims()`: asymmetric project JWTs are checked locally against the project's JWKS, skipping the per-request round trip to GoTrue that `getUser()` makes. Symmetric projects still fall back to GoTrue inside `getClaims()`.
- Dashboard, islands and island-detail fetch islands/zones/review dates in bulk and fold them with `supabase/functions/_shared/learning.ts` instead of two queries per island. `reviews-due` uses one embedded schedule→zone→island read. `ensureProfile` reads the trigger-created row first and only upserts when it is missing.

## 2. Source map

- `src/lib/supabase.ts` — browser Supabase client built from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; `null` when unconfigured.
- `src/lib/auth.tsx` — auth session: passwordless email code (`signInWithOtp` with `shouldCreateUser: true` + `verifyOtp({ type: 'email' })`), `signInWithIdToken` for the Google ID token issued for this origin, logout. Clears the query cache only when the signed-in account changes; visibility-triggered `SIGNED_IN` and `TOKEN_REFRESHED` events leave cached data alone.
- `src/lib/google-oauth.ts` — the browser half of Google sign-in: builds the authorization-code request (random `state`, PKCE `code_challenge`, SHA-256 **hex** nonce, `prompt=select_account`) with `redirect_uri` = `<origin>/login`, stores the pending request in `sessionStorage`, reads and validates the callback (`code`, `state`, 10-minute window, URL cleaned afterwards) and calls the `google-signin` Edge Function for the ID token.
- `supabase/functions/google-signin/index.ts` — public Edge Function (`verify_jwt = false` in `supabase/config.jsonc`) that trades the Google authorization code for an ID token using `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, enforcing its own origin allow-list (`APP_ORIGIN`, optional `GOOGLE_ALLOWED_ORIGINS`) and checking the token's audience, issuer, expiry and nonce before returning it.
- `src/pages/login.tsx` — unified passwordless entry: a Pippin-on-the-route splash (`RouteIntro` — ONE requestAnimationFrame timeline drives Pippin's constant-cadence run along the dotted route, the route dashes (two whole cycles that stop on arrival), the logo/tag entrance, a 400 ms hold and the 0.55 s exit slide; first visit per tab session, skipped for reduced motion; the email/code card swap is a synchronous Framer spring with a reduced-motion branch and the host Pippin's two Lottie poses pause/resume rather than rebuilding), then one card with the custom Continue with Google button, a single email field and Continue with Email. Both entry buttons are `ForgeActionButton`s in the chunky pop-pill tones (`pop-light` for Google, `pop-primary` for Email), so they keep their landing-page look while idle and play the shared forge sequence when pressed (`Taking you to Google` → finish; `Sending your code` → `Code sent`). A second card takes the masked six-box 6-digit code (auto-verifies at six digits, resend cooldown, error shake); its Verify button also uses the `entry` forge sequence. New accounts land on the onboarding card; returning ones land on the dashboard. On return from Google (`/login?code=…`) a layout effect strips the query parameters, starts the Google button’s working state before first paint, exchanges the code through the `google-signin` function, signs in with the ID token, then runs the same unlock/stamp phases (`Finishing Google sign-in` → `Map unlocked` → `You’re in`) before navigating to `/app`. A `pageshow` handler resets the button if Back restores the page from the back/forward cache. Also holds the illustrated poster panel for desktop.
- `src/components/brand.tsx` — the approved lockup: Pippin tile (`/logo-mark.png` — the approved sticker head on the sheet's orange `#E85A2D`, with a soft sticker shadow) plus the swash wordmark with flag and swoosh (`/wordmark.png` on light surfaces, `/wordmark-light.png` on the dark login/sidebar panels). Used by the public header/footer, app shell, login, session welcome and 404.
- `src/App.tsx` — public/app routes, catch-all 404 and the shared TanStack Query client defaults (`staleTime` 60 s, `gcTime` 30 min, no refetch on window focus).
- `src/lib/api.ts` — typed Edge Function wrappers.
- `src/hooks/use-memorisle.ts` — TanStack Query queries/mutations and cache invalidation.
- `src/pages/` - login, dashboard, upload, review, reviews list, island detail, quiz, profile, 404.
- `src/public/` - the public site: `site.ts` (titles, descriptions, FAQ/HowTo copy, JSON-LD), `meta.ts` (client head updates), `public-layout.tsx`, and the landing/about/privacy/terms pages. `scripts/prerender.mjs` renders them to static HTML at build time.
- `worker/index.js` - Cloudflare Worker entry. Static assets are served first; the Worker returns `app-shell.html` for `/app*` and `/login`, `301`s old root routes under `/app`, and answers unknown paths with the app shell and a real `404` status.
- `src/components/memorisle-shell.tsx` — navigation shell, progress bar, stat chips. Mobile bar uses text tabs (Today / New / You) with stable `link-mobile-*` test ids and full names for assistive tech.
- `src/index.css` - Field Atlas design tokens (warm paper, ink, deep green, rust), serif/mono/sans stack, hairline utilities (`.field-label`, `.paper-slip`), the mobile form-field rule that keeps inputs at 16px so iOS Safari never zooms the page, the secondary button press/sweep feedback (`.btn-forge`), the landing-page chunky press pills (`.btn-pop`, `.btn-pop-light`, `.forge-pop` for `ForgeActionButton` in pop tones), the entry sequence keyframes (`forge-pencil`, `forge-lock`, `forge-stamp`, `forge-check`, `forge-rays`), and the Pippin pose motion: atlas poses (idle/celebration/encourage) draw on `<canvas>` via `PoseSprite`/the shared pose ticker, the remaining non-explorer poses live in Lottie timelines (`public/pippin-lottie/*.json`, played by lottie-web from `RedPanda`, which can pause/resume a mounted timeline without refetching), while the explorer gallops and turns on a single `<canvas>` driven by one `requestAnimationFrame` clock (`src/lib/explorer-engine.ts`) that owns both travel and frame choice - no CSS travel keyframes are used for Pippin. `prefers-reduced-motion` swaps every pose to its still WebP/poster, disables the decorative CSS animations and transitions, and collapses every remaining animation/transition duration to effectively zero (including progress bars, Forge fill/left, spinners, pulses and Radix enter/exit).
- `src/components/forge-action-button.tsx` — the shared processing button. Idle is the normal pill; while a request runs it becomes an ink track with a pencil drawing the route toward a marker; the check then stamps the page with a short ray burst. Sign-in and code entry (Continue with Google, Continue with Email, code verification) use the `entry` marker (`idle → working → unlocking → done`, padlock opening); upload, review, onboarding, profile save, freeze purchase, account deletion and quiz submission use the `route` marker. The `pop-primary` and `pop-light` tones wear the landing-page chunky pill (`.forge-pop`) while idle so the login buttons keep their original design; upload, review and other in-app buttons use the standard tones. `useForgePhase()` holds the stamp briefly for mutation-driven buttons; `prefers-reduced-motion` keeps the phase copy but drops the animation.
- `src/lib/island-theme.ts` — island palettes, deterministic theme assignment, star maths.
- `src/components/island-art.tsx` — inline SVG islands (7 themes), rope bridge, star row.
- `src/components/island-archipelago.tsx` — dashboard archipelago; islands alternate sides and connect with rope bridges. Themes pass via `?theme=` and are cached per island in `sessionStorage` so the detail page matches the card.
- `src/components/zone-trail.tsx` - zone path. Desktop uses an absolutely positioned trail measured with `ResizeObserver`; below `lg` it renders a vertical stack. Only one variant is mounted, so quiz links are not duplicated in the DOM. The active stop carries Pippin (welcome pose) and a "You are here" marker.
- `src/components/red-panda.tsx` + `src/components/explorer.tsx` + `src/components/pose-sprite.tsx` + `src/components/quiz-pippin.tsx` + `src/lib/explorer-engine.ts` + `src/lib/explorer-atlas.ts` + `src/lib/pose-runtime.ts` + `src/lib/pose-atlas.ts` + `src/lib/motion.ts` + `public/pippin/*.webp` + `public/pippin/explorer/*.webp` + `public/pippin/poses/*.webp` + `src/components/zone-crossing.tsx` + `src/components/zone-walker.tsx` - Pippin the red panda, cut out of the approved character sheet (palette `#E85A2D` / `#FFF6E6` / `#2C1B18` / `#F6B325` / `#1E5C46`): nine poses (`idle`, `welcome`, `explorer`, `study`, `streak`, `celebration`, `lightbulb`, `encourage`, `tired`) with the legacy names (`rest`, `walk`, `dance`, `cheer`, `lost`) kept as aliases. `src/lib/motion.ts` holds the shared Framer spring presets (`snappy`, `bouncy`, `gentle`) plus the rAF easing helpers used by every transition below. After pose batch 1, `idle`, `celebration` and `encourage` render from WebP frame atlases (`public/pippin/poses/`, built by `npm run atlas:pippin`); the remaining non-explorer poses (welcome, study, streak, lightbulb, tired) stay on Lottie timelines (`public/pippin-lottie/*.json`) unchanged and can move later with the same per-clip pipeline. The explorer is a hand-matted, frame-accurate rig cut from `reference/gallop.gif` (640×360, 10 fps): three WebP atlases in `public/pippin/explorer/` - gallop-right (8 frames, drawn right-facing frames 05-12; the clipped tails of frames 05-09 grafted back from the drawn complete f12 tail), turn (6 frames, 13-18, played once), gallop-left (12 frames, 19-30, the drawn left-facing art, never mirrored) - packed at 2× the 92px max display height (184px+ sprites). `EXPLORER_ATLASES`/`EXPLORER_CANVAS` in `src/lib/explorer-atlas.ts` are generated metadata. One `requestAnimationFrame` clock per actor (`src/lib/explorer-engine.ts`) moves the canvas via `translate3d` and picks the frame purely from distance travelled: `frame = floor(distance / strideLength × framesPerCycle) % framesPerCycle` with a 26.875 logical-px step per 0.1 s frame (right stride 215 logical px / 8 frames = 0.8 s cycle; left 322.5 / 12 = 1.2 s), so ground speed matches planted-foot speed at every display size (foot slip ≈ 0). `ExplorerLoop` (`ExplorerTurn` / `RedPanda motion="turn"`) runs `accelerate → run-right → brake (ease-out to zero speed) → turn clip forwards (once) → accelerate → run-left → brake → turn clip backwards (once)`, with no mirrored satchel and no frozen running pose; `RedPanda pose="explorer"` gallops in place (`ExplorerIdle`), `ExplorerJourney` drives the one-way login splash and the zone crossing. Atlases are preloaded and decoded before first play with `poster.webp` (the first painted frame) as the placeholder and reduced-motion still; playback pauses on `document.hidden` or when scrolled out of view via `IntersectionObserver`. The island walker keeps ONE actor mounted with three cross-faded pose layers (gallop canvas, welcome Lottie, celebration Lottie; hidden Lotties pause rather than unmount/refetch). On horizontal trails it waits on the completed stop's shoulder for 1.2 s (`wait`), hops down onto the trail (`board`), gallops it at a gait-paced 48 px/s (1.8-5.2 s by distance; frames from distance on the same rAF tick, left atlas on leftwards stretches, no CSS bob, no mirror flip), hops onto the next stop's shoulder and settles into the celebration pose (`settle`). Trails whose samples are mostly vertical (`|dy| > |dx|`, e.g. the mobile stack and row jumps) skip the sideways gallop: Pippin hop-travels in alternating springy arcs between landings with the welcome pose, then cross-fades to celebration. Dust puffs are driven by the same rAF and drift along the path tangent (vertical on vertical trails), and all Framer hops/pose fades use the shared springs. The zone crossing gallop keeps the atlas's fixed 10 fps cruise cadence (its duration is derived from distance, no clamped duration); on arrival it springs (Framer `gentle` out / `bouncy` in) from the runner into the static celebration WebP, then unmounts the journey canvas — no paired CSS transitions or mounted celebration Lottie. `allMastered` still shows the celebration card. The brand tile, favicons and PWA icons (`logo-mark.png`, `favicon.ico`, `apple-touch-icon.png`, `pwa-*.png`) and the social preview (`logo.png`) use the approved sticker head on orange. The celebration artwork's baked ground shadow was removed (it read as a pale puddle on dark sections); the CSS drop-shadow at those spots grounds him instead.
- `src/components/review-list.tsx` - due reviews grouped by island. The dashboard renders a four-item preview and links to the full `/app/reviews` page; there is no queue cap.
- `src/components/session-welcome.tsx` - once-per-session primer shown after login: a drawn route, the day's reviews/quests/streak, and one action. It stays until the learner presses **Open my map** (no auto-dismiss), so the intro cannot flash past unread. When reviews are waiting it also offers **Clear N reviews**.
- `src/hooks/use-pinned-bottom-bar.ts` — re-anchors the mobile tab bar to the visual viewport only when pinch-zoomed; at normal zoom it leaves native `position: fixed` alone so the Android address-bar animation cannot drag the bar.
- `src/components/daily-goal-onboarding.tsx` — first-run onboarding as a chat with Pippin (intro → name → daily minutes → reminder time with quick-pick chips → recap), one speech-bubble question at a time with ONE persistent Pippin actor (all five step poses stay mounted and cross-fade, hidden Lotties pause, nothing remounts), per-step cached typewriter text (going Back to a seen step shows its text immediately or resumes without restarting), overlapping spring step swaps (`SPRINGS.snappy`, not serial waits) and a 01/04 progress bar. Full-screen sheet on phones (16px inputs so iOS never zooms, 44px+ tap targets, controls pinned to the bottom), centred card on desktop. Saves display name / daily goal / reminder / timezone and marks the profile onboarded; Skip saves only the fallback name. Test IDs preserved (`input-onboarding-name`, `onboarding-goal-<n>`, `input-onboarding-reminder`, `button-onboarding-save`, `button-onboarding-skip`) plus `button-onboarding-continue/-back` and `button-reminder-<HH:MM>`.
- `src/preview.tsx` + `preview.html` — dev-only design lab at `/preview.html` with sample data; not part of the production build.
- `vite.config.ts` — React, Tailwind 4, PWA/Workbox, chunk splitting.
- `supabase/migrations/001_initial_schema.sql` — schema, auth trigger, RLS, Storage bucket, Storage policies.
- `supabase/migrations/002_atomic_quiz_attempts.sql` — `submit_quiz_attempt` RPC.
- `supabase/migrations/011_perf_indexes.sql` — indexes for the bulk zone/review reads.
- `supabase/migrations/012_energy_always_costs.sql` - redefines `submit_quiz_attempt` so every first attempt on a zone costs one energy (no perfect-score refund); reviews/repeat attempts stay free.
- `supabase/migrations/013_fix_auth_trigger_email_reuse.sql` - redefines `handle_new_memorisle_user` to delete an orphaned `public.users` row (left by a dashboard-deleted Auth user) before creating the new user/profile, so the same email can sign up again without hitting `users_email_key`.
- `supabase/migrations/014_append_only_quiz_saves.sql` - `save_generated_quiz` no longer deletes existing quiz rows before inserting; each generation returns its own persisted id, concurrent quiz requests cannot invalidate each other, and `quiz_attempts` history is never cascaded away.
- `supabase/migrations/015_security_hardening_followup.sql` - audit follow-ups: repeat/review attempts award no XP/gems and credit no study time (600s cap on credited seconds); `study_heatmap()` aggregates attempts in SQL; (zone, user, created_at) index on quizzes plus one-time retention cleanup; DB checks mirroring profile validation (goal range, extracted-text length, timezone trigger); trigger functions and TRUNCATE revoked from `authenticated`.
- `supabase/migrations/016_quiz_answer_checks.sql` - instant answer checks without answer-key leakage or farming: `quiz_answer_checks` (RLS select-own, writes only through the definer RPC; PK `(user_id, quiz_id, question_index)`), `check_quiz_answer(p_quiz_id, p_question_index, p_selected)` records the first selected option and returns `{ isCorrect, correctText, explanation? }` unchanged on repeat/probe calls, and `submit_quiz_attempt` scores recorded first answers (submitted answers only fill unchecked questions) and clears the rows when the attempt completes. Reward, energy and review/practice rules are untouched.
- `supabase/migrations/017_quiz_answer_attempt_window.sql` - six-hour attempt window for recorded first answers: `check_quiz_answer` deletes expired rows (older than 6 hours) for that `(user, quiz)` before recording; `submit_quiz_attempt` ignores expired rows (falling back to the submitted answer) and clears both fresh and expired rows when the attempt completes. XP, gem and energy rules are untouched.
- `src/lib/quiz-feedback.ts` (+ `quiz-feedback.test.ts`) - retry-once helper, haptic patterns, Web Audio blip schedules (<=150 ms), mute preference, Pippin reaction pose mapping and XP count-up easing.
- `src/components/quiz-feedback-sheet.tsx` / `src/components/quiz-pippin.tsx` / `src/components/pose-sprite.tsx` - bottom feedback sheet (green right / red wrong, shake on wrong, pop badge, correct answer + explanation, Continue) and persistent Pippin pose layers (idle/celebration/encourage atlases via `PoseSprite`; encourage plays once with a code-drawn warm glow then springs back to idle; layers never remount).
- `scripts/pippin-atlas/` - per-clip pose-atlas pipeline: `atlas_lib.py` (ffmpeg extraction, per-clip corner key sampling, soft/soft-glow/hard-subject matting + despill, anchor normalisation, premultiplied resampling, WebP packing/encoding, poster), `build_pose_atlases.py` (`npm run atlas:pippin`; writes `src/lib/pose-atlas.ts` + `public/pippin/poses/*.webp` + `build-report.json`), `clips/*.json`, `anchor.json`, `make_acceptance.py` (contact sheets + report under `assets/acceptance/pose-batch-1/`).
- `assets/source-clips/` - batch-1 source GIFs (idle, Celebrate, wrong-answer) and `assets/acceptance/pose-batch-1/` untracked acceptance artifacts.
- `supabase/tests/016_quiz_answer_checks.test.sql` + `scripts/test-db.mjs` - Postgres function tests run by `npm run test:db` in a disposable Docker container.
- `supabase/functions/_shared/` - CORS, Gemini, auth (token claims), row mappers, quiz validation and pure learning aggregations (`learning.ts`).
- `scripts/cleanup-orphaned-storage.mjs` — report/delete uploads whose Auth user was deleted outside the app.

## 3. Data model

| Table | Purpose |
| --- | --- |
| `users` | Application identity mirrored from `auth.users` |
| `user_profiles` | XP, level, streak, energy, gems, freezes, daily goal, daily study seconds, timezone, reminder time, onboarding flag, display name |
| `islands` | Uploaded source metadata, extracted text, confidence, OCR words, progress |
| `zones` | Ordered chunks with `locked`, `available`, `in_progress`, `mastered`, `review_due` |
| `quizzes` | Validated ten-question objects stored per user and zone |
| `quiz_attempts` | Server-scored attempts and reward ledger values |
| `review_schedule` | Next review date and repetition metadata |
| `study_days` | One row per local calendar day the learner studied or froze (drives the streak strip) |
| `daily_quests` | Three per-day objectives and their claim state |
| `gem_transactions` | Append-only reward/spend audit rows |

Every user-owned table has RLS enabled. Functions use a user-scoped Supabase client created from the request bearer token, so `auth.uid()` remains the ownership boundary. The private `documents` bucket only permits authenticated owners to read, upload, or delete objects under `<auth.uid()>/...`.

`submit_quiz_attempt` is a `SECURITY DEFINER` function. It re-reads the stored quiz, scores the submitted options, and commits the attempt plus every gamification side effect in one transaction.

Dates are **local to the learner**, not UTC. Each profile stores an IANA `timezone` chosen during onboarding. `memorisle_local_date(tz)` returns the calendar date in that zone, and both `submit_quiz_attempt` and the `dashboard` / `reviews-due` functions use it, so a 11 pm session in Lagos still counts for that day instead of rolling over at UTC midnight.

## 4. Edge Function contracts

All product functions require `Authorization: Bearer <Supabase access token>` and support `OPTIONS`. The one exception is `google-signin`, which runs before the learner has a session (`verify_jwt = false`) and authenticates the caller by origin, by the one-time Google code and by the ID token's audience, issuer, expiry and nonce.

| Function | Method | Body | Purpose |
| --- | --- | --- | --- |
| `dashboard` | GET | — | Profile, daily quests, seven-day streak strip, islands, due reviews, recent activity, daily progress |
| `islands` | GET/POST | island metadata on POST | List or create an island |
| `island-detail` | POST/PATCH | `{ islandId, ...updates }` | Read or update an island and its zones |
| `island-generate-zones` | POST | `{ islandId }` | Generate, validate, and store the ordered map |
| `zone-detail` | POST | `{ zoneId }` | Read one user-owned zone |
| `zone-quiz` | POST | `{ zoneId }` | Return a valid stored quiz or regenerate one |
| `quiz-attempts` | POST | `{ quizId, zoneId, answers, timeSpentSeconds }` | Validate the request boundary, then call the atomic RPC |
| `profile` | GET/PATCH | `{ dailyGoalMinutes, timezone, reminderTime, notificationsEnabled, onboarded }` on PATCH | Read/update profile and 365-day heatmap |
| `reviews-due` | GET | — | Spaced-repetition queue, due on or before the learner's local date |
| `energy-refill` | POST | `{ method: "natural" \| "gems" }` | Apply time-based refill, or spend 40 gems for a full bar once per local day, and return countdown state |
| `streak-freeze` | POST | `{ action: "buy" }` | Buy a streak freeze for gems (freezes are applied automatically when a day is missed) |
| `claim-daily-quest` | POST | `{ questId }` | Pay a completed quest's gem reward once |
| `google-signin` | POST (public) | `{ code, codeVerifier, nonce }` | Exchange a Google authorization code for a Google ID token (`signInWithIdToken` then creates the session) |

AI functions:

- `extract-pdf-text` - fallback for scanned PDFs: accepts a private `filePath`, downloads the PDF server-side, asks Gemini for clean study text and confidence. Digital PDFs are read in the browser with `pdfjs-dist` and never reach this function.
- `ocr-handwritten` - accepts a private `filePath`, downloads the image, returns text plus per-word confidence.
- (The unused legacy `generate-zones` / `generate-quiz` preview endpoints were removed in the pre-launch audit; the product paths above are the only AI entry points. `consume_ai_quota` keeps its `quiz-legacy`/`zones-legacy` kinds reserved.)

Gemini model defaults live in `supabase/functions/_shared/gemini.ts` and can be overridden with `GEMINI_MODEL` / `GEMINI_VISION_MODEL`. Defaults are `gemini-3.5-flash-lite` for text and `gemini-3.5-flash` for PDF/image input. `callGemini` joins every returned part: Gemini 3 splits long answers across several parts, and reading only the first part truncates JSON. It retries `429` and `503` once with backoff, so a transient rate limit does not lose the learner's upload.

Structured output keeps the JSON reliable: zone maps use `responseSchema` (5-15 zones, `title` + `chunkText`) and quizzes use `QUIZ_RESPONSE_SCHEMA` (exactly 10 questions with 4 options, `correct_answer`, `explanation`, `difficulty`). `generateQuizQuestions` retries once if the model returns a structurally valid but unusable quiz, for example a `correct_answer` that does not match any option.

The quiz prompt reuses questions that already exist in the source. Past papers and question banks keep their wording, options and marked answer; the model only writes the explanation when the source does not provide one. Option text is requested without letter prefixes because the UI adds its own A-D labels.

## 5. Quiz validation

`supabase/functions/_shared/quizValidation.ts` is the source of truth for Gemini output:

- exactly ten questions;
- exactly four string options per question;
- `correct_answer` must exactly match one option;
- valid Bloom difficulty metadata;
- normalized `correctOption` indexes;
- JSON or fenced-JSON responses only.

`zone-quiz` validates stored JSON before returning it. `get_zone_quiz` ignores malformed stored quiz rows; `save_generated_quiz` appends a new quiz rather than deleting old ones, so a prepared quiz is never sent to a learner without a persisted row behind it and concurrent requests cannot invalidate each other. The browser shares one in-flight `zone-quiz` request per zone so duplicate mounts do not spend Gemini quota twice. The response carries only `id`, `prompt`, and `options`; both `correctOption` and `explanation` stay server-side because an explanation usually names the right answer.

`quiz-attempts` validates the stored question shape again and passes only ordered question indexes and selected option text to `submit_quiz_attempt`. The RPC reads the stored options and correct indexes again, so direct client calls cannot choose their own score. If saving fails, the quiz page keeps the feedback sheet, selection and answers on screen so Finish session can be retried; unlike `check_quiz_answer`, submit is not auto-retried because it awards XP/gems/energy and a blind retry after a dropped response could double-award them.

### 5.1 Instant answer checks (migration 016)

`check_quiz_answer(p_quiz_id, p_question_index, p_selected)` is the only way the browser learns correctness before submitting:

- It locks the quiz row (`FOR UPDATE`), rejects quizzes that do not belong to `auth.uid()` with "Quiz was not found", validates the stored question and records the first selected option in `public.quiz_answer_checks` with PK `(user_id, quiz_id, question_index)`. The insert is `ON CONFLICT DO UPDATE` with a no-op assignment so concurrent calls still return the first stored option.
- Repeat calls, including probes with every other option, return the recorded result `{ isCorrect, correctText, explanation? }` unchanged (an empty explanation is omitted). The correct answer and explanation are revealed only after a selection is recorded, so looking at feedback never helps a later check.
- `quiz_answer_checks` has RLS enabled with a select-own policy; `authenticated` only has SELECT (no direct insert/update/delete). Rows cascade with the user or quiz.
- `submit_quiz_attempt` scores each question from the recorded first answer when one exists and falls back to the submitted `selectedOption` only for questions never checked, so the review payload matches the score. Migration 017 gives recorded answers a six-hour attempt window: rows with `checked_at` older than 6 hours are expired, `check_quiz_answer` deletes expired rows for that `(user, quiz)` before recording, and `submit_quiz_attempt` ignores expired rows. The same function clears every recorded row for the quiz at the end of the completed attempt, so **Try again** / practice on the same quiz starts a fresh in-progress attempt. Review/practice rewards, XP, gem and energy rules are untouched; the `quiz_answer_checks_quiz_idx` index supports cascade and cleanup.
- `src/lib/api.ts#checkQuizAnswer` invokes the RPC through PostgREST; `src/lib/quiz-feedback.ts#withSingleRetry` retries a transient failure once (300 ms) and skips permanent errors ("Quiz was not found", auth). The SQL test suites (`supabase/tests/016_quiz_answer_checks.test.sql` and `017_quiz_answer_attempt_window.test.sql`, run by `npm run test:db`) cover repeat calls, probing all options, submit consistency including overflow from unchecked questions, review/practice and perfect-first-attempt rewards, RLS/ownership rejection for another user, and the six-hour window (expired rows ignored/deleted, fresh rows still lock, submit clears both).

**Client flow** (`src/pages/quiz.tsx`): select an option → **Check** (optimistic "Checking" state held for a 280 ms minimum beat, well under 400 ms on a fast connection) → the server records the first choice → a bottom sheet springs up green for right or red for wrong with the correct answer, explanation and **Continue**. Motion uses the shared `SPRINGS` (`snappy` for option/Pippin state, `bouncy` for the sheet, badge and combo, `gentle` fallback), a tiny shake on wrong, a pop badge on right, a spring progress bar (`memorisle-shell.tsx`), and a combo pill after two correct answers in a row. `QuizPippin` keeps every pose layer mounted: idle while thinking/resting, celebration on right (once, holds last frame), encourage on wrong (once, warm code-drawn glow, then springs back to idle when it finishes), tired on a low finish; pose swaps only cross-fade opacity and pause inactive layers, never remount. Haptics use `navigator.vibrate` (32 ms right, `[36, 56, 36]` wrong); optional Web Audio blips end within 150 ms and sit behind a persisted mute toggle (`memorisle:quiz-sound-muted`), and the AudioContext is warmed during idle so the first Check does not pay audio initialisation time. After the last Continue, XP counts up with Pippin reacting to the score before the existing result screen. All motion branches respect `prefers-reduced-motion`; haptics, sounds and the network retry are not motion and stay active.

## 6. Option shuffling

`src/lib/shuffle.ts` builds the version of a quiz a learner sees. The server's stored quiz is never mutated; `presentQuiz` maps each question through `shuffleQuestionOptions` and reorders its options. The answer key is not in the browser payload, so a shuffle cannot reveal or preserve a correct letter. A one-option question is left untouched.

Scoring is unaffected: `src/pages/quiz.tsx` sends the selected option's text to `check_quiz_answer` and later submits it, and `submit_quiz_attempt` compares the recorded (or, if never checked, submitted) text with the stored correct option text. Letter positions only exist in the browser. `npm run test:unit` covers option completeness, the absence of any key on the presented question, and the quiz-feedback helpers (retry, haptics, blip lengths, mute preference, pose mapping, count-up).

Run the Node function and unit suites, and the Postgres RPC tests (Docker required):

```powershell
npm run test:functions
npm run test:unit
npm run test:db
```

## 6. Gamification rules

- Energy caps at 5 and refills one point every six hours. The profile and dashboard reads heal the stored value before responding, and an open tab watches its countdown and calls `energy-refill` when it reaches zero, so the number cannot sit at 0 with a finished timer.
- A first attempt on a zone always costs 1 energy, perfect score included. (A perfect first attempt used to refund the point; migration 012 removes that, which was making energy stay at 5/5 after a 10/10 quiz.) **Reviews and repeat practice cost 0 energy**, because the schedule is trying to build the habit of returning.
- **Gem refill:** while below 5 energy, the profile page and sidebar offer **Refill to full** for 40 gems. `refill_energy_with_gems()` locks the profile row, refuses when already full, when the learner has fewer than 40 gems, or when the same local day already has an `energy_refill` ledger row, then writes the energy and the negative gem transaction together. The price and the daily cap live on the server; the browser only asks.
- Every correct answer earns 10 XP; a perfect ten-question quiz earns an additional 25 XP. A flawless result also shows a prominent "Flawless: +25 XP · 5 gems" banner on the result card, calling out the bonus already included in the earned totals.
- A normal completed quiz earns 1 gem; a perfect quiz earns 5 gems.
- `level = floor(xp / 100) + 1`.
- Streak days use the profile's IANA timezone. A quiz on the same local day preserves the streak; the next local calendar day increments it; a longer gap resets to 1.
- A single missed day is covered automatically by one streak freeze, if the learner holds one. Freezes cost 50 gems and a learner can hold two. A larger gap is a real break and is never papered over.
- Three daily quests are created per local day: finish one quiz (5 gems), score 80% or higher (5 gems), and clear a review (5 gems). Rewards are claimed with `claim_daily_quest`, which pays once.
- `study_days` records each studied or frozen day, and the dashboard turns the last seven into the streak strip.
- A score of at least 80% marks the zone mastered. A score at or above the zone's `unlock_threshold` (70% by default) opens the next zone, so 70-79% crosses over without the mastered stamp.
- New review schedules are due in one, three, or seven days based on quiz performance. The island detail joins `review_schedule` to mark zones whose review is due, and the trail turns that into a badge without changing the authoritative zone status.
- Profile heatmap values aggregate completed quiz minutes over the previous 365 days.
- Quiz scoring, energy consumption, profile rewards, attempt history, gem transactions, study days, quest progress, zone progression, island totals, and review scheduling are committed atomically by `submit_quiz_attempt`.
- The result payload carries `leveledUp`, `streakExtended`, `freezeUsed`, and `isReview`, so the end-of-session celebration can be driven by server facts instead of a second profile query.
- When an attempt opens the next zone, the result screen shows Pippin (explorer gallop rig on one rAF clock) running across the trail at the fixed atlas cadence and springing into the static celebration pose on arrival; when the attempt masters the final zone, Pippin celebrates. Returning to the island passes `pandaCrossing` through router state, so the island repeats the walk from the completed stop to the newly opened one: Pippin is visible on the completed stop's shoulder, waits 1.2s, hops onto the trail and walks to the next stop, then the "You are here" marker takes over. `IslandDetailPage` clears the one-shot router state with `history.replaceState` rather than `navigate(replace)`: navigating re-rendered the route and remounted the page a beat after opening, which dropped the crossing and left the panda already resting on the next stop. The sessionStorage fallback is consumed on arrival so later visits do not replay the walk. The island trail also marks the active stop with Pippin. `prefers-reduced-motion` shows the final state without the walk.

## 6.1 Pippin pose atlases (batch 1)

`scripts/pippin-atlas/` is the generic clip-to-atlas pipeline (`npm run atlas:pippin`; needs Python 3 with Pillow + numpy + imageio-ffmpeg, or `ffmpeg` on `PATH`). Add a clip by dropping a small JSON file in `scripts/pippin-atlas/clips/` (pose, source GIF, output/poster paths, mode, fps, posterFrame, maxDisplayHeight, matte settings, webp budget) and rerunning; the pipeline regenerates `src/lib/pose-atlas.ts` and writes `public/pippin/poses/*.webp`. It never hard-codes a key colour: the key is the median of the four 8×8 corner patches of frame 0 (idle `rgb(24,205,36)`, celebration `rgb(20,213,27)`, encourage/wrong-answer `rgb(237,46,152)`).

- **Extraction:** ffmpeg writes every native 640×360 GIF frame as PNG with `-fps_mode passthrough` and `-pix_fmt rgb24` (no scaling/filters, 30 frames at 10 fps).
- **Matte / despill:** `soft` (idle) ramps alpha by RGB distance to the key (`noiseFloor` 36, `fullDistance` 120), un-premultiplies partial pixels against the key and clamps excess green to `max(red, blue)`. `soft-glow-protected` (celebration) derives alpha for glow/sparkles from distance to the key (`fullDistance` 260), un-premultiplies against the key, despills green, protects the solid body mask (flood from the border through green-dominant background/effect blends so interior pink/gold survives), and smooth-feathers alpha over the top 24 source px because sparkles touch y=0. `hard-subject` (encourage) flood-keys the magenta background/halo out (`backgroundThreshold` 120), keeps only the largest subject component (binary alpha → baked amber halo stripped) and despills magenta on the 1px boundary only; pink paw pads, ear-inner and nose survive (acceptance verifies 1,723 interior pink pixels, 0 missing).
- **Shared anchor:** `scripts/pippin-atlas/anchor.json` stores the reference from idle frame 0: hat-brim width 168.25px, feet baseline y 332 (bottom pixel +1), torso centre x 320.5, plus the shared normalized viewport `x 120, y -26, w 416, h 366` with anchor (320.5, 332) in 640×360 source units. Each clip's frame 0 is measured the same way; clip scale = 168.25 / clip hat width (idle 1.000000, celebration 1.043948, encourage 0.981622), then translated so torso centre and feet baseline land on the idle reference. Frames are resampled premultiplied into that viewport, trimmed to their own non-transparent bounds and packed as WebP atlases; `frames[].ox/oy` are pixel offsets from the anchor in the shared canvas coordinate space (like `explorer-atlas.ts`).
- **Resolution / budget:** canvas height starts at 2× the largest call-site display height for the pose: idle 112px (new quiz rest slot), encourage 156px (onboarding reminder sm height), celebration 190px (landing hero card). Each atlas must be ≤300 KiB. Idle fits at 2×: 189,376 B, canvas 255×224, quality 72. Encourage fits at 2×: 287,886 B, canvas 355×312, quality 72. Celebration exceeds the budget at 2× (606 KB at q72/52), so the pipeline lowers quality and rescales the texture (`alphaQuality` 75): final quality 54, texture scale 0.6243× (canvas 269×237), 297,752 B — all 30 frames kept. `pingPong` / `frameRange` support is implemented for the idle fallback (only used if idle ever exceeds budget; current batch is full 0-29 forward loop).
- **Modes / posters:** idle = loop (full 30 forward, clean seam), celebration = once (hold last frame; poster frame 10, arms up before the peak glow), encourage = once (hold last frame; poster frame 14, mid-shrug; closest `codeGlow: warm` radial gradient drawn behind the sprite in code, fading in with the clip and out on return to idle). Posters (`*-poster.webp`) drive reduced motion.
- **Runtime:** `src/lib/pose-atlas.ts` is generated metadata; `src/lib/pose-runtime.ts` holds pure `poseFrameAt` frame math (loop, once, once-then-loop, ping-pong), the one `SharedPoseTicker` that every sprite shares (single rAF, 50ms dt clamp, pauses on `document.hidden`, resumes without a catch-up jump), and the lazy atlas loader (uses `createImageBitmap` so the WebP decode never blocks the first canvas draw; falls back to `decode()` + canvas copy). `PoseSprite` (`src/components/pose-sprite.tsx`) hides the canvas until frame 0 is drawn, pauses when inactive/off-screen (`IntersectionObserver`), restarts once poses from frame 0 on re-activation, holds the last frame, reports `onDone` and supports `once-then-loop`. `RedPanda` keeps every prop (plus optional `onDone`), adds `idle` to `PandaPose`, and routes only `idle`/`celebration`/`encourage` to `PoseSprite`; all other poses stay on Lottie. `QuizPippin` preloads the three atlases once, renders idle as rest, celebration on right, encouragement on wrong with the warm code glow, and on encourage `onDone` spring-cross-fades back to idle (layers remain mounted). The quiz page warms the AudioContext while idle so the first Check does not pay audio init time.
- **Acceptance artifacts:** `scripts/pippin-atlas/make_acceptance.py` writes `assets/acceptance/pose-batch-1/` (untracked): `contact-idle.png`, `contact-celebration.png`, `contact-encourage.png` (12 source matte frames above the 12 matching packed-atlas frames, each composited over light `#F5F0E6` and dark `#1B2420`, poster frame starred) and `report.json` (per-clip bytes, key, scales, canvas, poster; idle loop-seam mean abs diff: 4.3412 source / 4.5625 atlas over premultiplied RGBA 0-255; encourage pink verification). Unit tests (`src/lib/pose-atlas.test.ts`) cover frame math + ticker pause/resume; `tests/pose-atlas.spec.ts` covers 390×844 and desktop: one visible pose, 0 long tasks, anchor drift ≤1px across idle→celebration→idle, encourage plays→returns to rest, restart at frame 0, warm glow, and reduced-motion poster.

## 7. Upload and extraction flow

1. The browser requires an active Supabase Auth session.
2. Each file is uploaded directly to `documents/<user-id>/<random-name>`. Photo islands accept up to six images at a time and are read in the order selected; PDF islands accept one PDF. The first uploaded object is stored as the island's `file_url`; the rest remain in the owner's private folder.
3. For a digital PDF the browser reads the text layer with `pdfjs-dist`; no file bytes leave the browser. A scanned PDF first tries the whole-file `extract-pdf-text` path; if the model rejects it or the file is over 8 MB, the browser renders each page to a JPEG and calls `ocr-handwritten` per page instead. Images call `ocr-handwritten` with only their private path, and the function downloads the object with the user-scoped client before calling Gemini. Multi-page photo islands call `ocr-handwritten` once per image and join the pages with `--- Page n ---` markers.
   `pdfjs-dist` needs `crypto.randomUUID`, which browsers only expose in secure contexts; `src/lib/pdf.ts` installs a `getRandomValues`-based fallback so PDFs also read when the dev server is opened from a phone over `http://192.168.x.x`.
4. The browser creates the island with extracted text and confidence metadata (the mean across photo pages).
5. The learner edits and approves the text before `island-generate-zones` runs.

No service-role key, Gemini key, raw PDF bytes, or image bytes are shipped to the browser. Reading digital PDFs client-side also keeps large textbooks under the Edge Function memory limit.

## 8. Build and deployment

### Web app

```powershell
npm run build          # typecheck + dist/
npm run preview        # serve dist/ on http://localhost:4173
```

- Output: `dist/`
- Sites: production (`main`) is `https://memorisle.com`; dev (`dev`, `wrangler.dev.jsonc`, `NOINDEX=1`) is `https://dev.staging.memorisle.com`
- Runtime values: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_CLIENT_ID` (public OAuth Web client ID; without it Continue with Google explains that the build is not configured)
- Public HTML: `/`, `/about`, `/privacy`, `/terms` are prerendered; `/app*` and `/login` get the empty app shell from `worker/index.js`; unknown paths get the shell with a real 404
- PWA: `dist/manifest.webmanifest`, `dist/sw.js`, `dist/registerSW.js` (assets precached, navigations always network)

### Supabase

1. Run `supabase/migrations/001_initial_schema.sql`.
2. Run `supabase/migrations/002_atomic_quiz_attempts.sql`.
3. Run `supabase/migrations/003_grants.sql` (grants for the `authenticated` role; required on newer projects).
4. Run `supabase/migrations/004_delete_account.sql` (legacy self-service deletion RPC, revoked in 007).
5. Run `supabase/migrations/005_daily_loop.sql` (energy, quests and streak-freeze RPCs).
6. Run `supabase/migrations/006_display_name.sql` (display-name support).
7. Run `supabase/migrations/007_security_hardening.sql` (AI quotas, server-side quiz key, locked-zone guard, narrow grants, service-only `delete_account_for`).
8. Run `supabase/migrations/008_reviews_and_energy_refill.sql` (once-per-day gem energy refill and its ledger index).
9. Run `supabase/migrations/009_memorisle_branding.sql` (renames the auth-profile function and the local-date helper; the auth trigger keeps its name because renaming it needs ownership of `auth.users`).
10. Run `supabase/migrations/010_upload_restrictions.sql` (limits the `documents` bucket to PDF/JPEG/PNG/WebP/HEIC/HEIF and 50 MB).
11. Run `supabase/migrations/011_perf_indexes.sql` (indexes for the bulk zone/review reads).
12. Run `supabase/migrations/012_energy_always_costs.sql` (every first attempt costs one energy, even a perfect score).
13. Run `supabase/migrations/013_fix_auth_trigger_email_reuse.sql` (auth trigger clears a stale `public.users` row from an account previously deleted outside the app, so the same email can sign up again).
14. Run `supabase/migrations/014_append_only_quiz_saves.sql` (quiz saves append a new row instead of deleting earlier quizzes).
15. Run `supabase/migrations/015_security_hardening_followup.sql` (review/practice award no XP/gems; heatmap SQL; DB validation mirrors).
16. Run `supabase/migrations/016_quiz_answer_checks.sql` (instant answer checks: `quiz_answer_checks` with RLS, `check_quiz_answer`, and recorded-first-answer scoring in `submit_quiz_attempt`; safe to re-run).
17. Run `supabase/migrations/017_quiz_answer_attempt_window.sql` (six-hour attempt window for recorded first answers; safe to re-run).
14. Configure **Auth → Providers → Email**; turn **Confirm email off** so new emails receive the code on the first request, and enable email OTP (length 6) for the passwordless path.
15. Set the Magic Link subject to `Your Memorisle sign-in code` and put `{{ .Token }}` in the **Magic Link** email template (paste `supabase/templates/magic-link.html`).
16. Configure **Auth → Emails → SMTP** before inviting users outside the Supabase project. Do not use Microsoft 365 SMTP: GoTrue's Magic Link message is rejected by Exchange Online (`504` / `502 5.3.3`). Use a transactional provider.
17. Keep the Site URL / redirect URLs pointed at the deployed origin for fallback links and confirmation emails.
18. Set `GEMINI_API_KEY` and `APP_ORIGIN` as Edge Function secrets.
19. For Google sign-in: create a Google **Web application** OAuth client with `https://memorisle.com/login`, `https://dev.staging.memorisle.com/login` (and `http://localhost:5173/login` for local work) in its **Authorized redirect URIs** and the matching origins as **Authorized JavaScript origins**; enable the Google provider in Supabase with that client; then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as Edge Function secrets (plus `GOOGLE_ALLOWED_ORIGINS` for any extra origins) and `VITE_GOOGLE_CLIENT_ID` (the same Client ID) in `.env.local` and in the Cloudflare Workers Builds variables (`memorisle` and `memorisle-dev`). The dev Edge Function environment must also use `APP_ORIGIN=https://dev.staging.memorisle.com`. `supabase/config.jsonc` already declares `google-signin` with `verify_jwt = false`.
20. Deploy all top-level directories under `supabase/functions/` (this includes `google-signin`).

## 9. Security and operations

- Auth is passwordless. `signInWithOtp({ email, options: { shouldCreateUser: true } })` emails a 6-digit token (the Magic Link template must include `{{ .Token }}`; **Confirm email** must be off, otherwise Supabase sends the Confirm signup link instead of the code on a new email's first request); `verifyOtp({ email, token, type: 'email' })` creates the session in the requesting tab and confirms the address. Unknown emails become accounts (the auth trigger creates `users`/`user_profiles` with `onboarded = false`, so the dashboard shows the onboarding card); known emails go straight to their map. Session state comes from `onAuthStateChange`.
- Google sign-in runs on the app's own origin rather than Supabase's hosted OAuth callback, so Google's account chooser shows `memorisle.com` instead of `<project-ref>.supabase.co`. `src/lib/google-oauth.ts` redirects to `accounts.google.com/o/oauth2/v2/auth` with `redirect_uri = <origin>/login`, PKCE (`S256`), a random `state` and the SHA-256 **hex** digest of a random nonce; Google returns `?code=…&state=…` to `/login`; the page validates the state and the 10-minute window, calls the public `google-signin` Edge Function with the code, verifier and the same hex nonce, and signs in with `supabase.auth.signInWithIdToken({ provider: 'google', token, nonce })`, passing the **raw** nonce because Supabase hashes it with SHA-256 and compares that with the ID token's `nonce` claim. The function refuses origins outside `APP_ORIGIN` / `GOOGLE_ALLOWED_ORIGINS`, validates the request shape, exchanges the code with `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (server-side only) and rejects tokens with the wrong audience, issuer, expiry or nonce. Supabase's Google provider must still be enabled with the same Client ID so the ID token is trusted.
- The login screen is animated: a short splash where the panda walks the dotted route (once per tab session, skipped with `prefers-reduced-motion`), a spring-slide between the email and code cards (Pippin waves over the email card and studies over the code card), and the shared forge sequence on the Google, Email and Verify buttons (Continue with Google holds its track briefly before leaving for Google, and on return from Google it runs working → unlocking → done while the code is exchanged and the session is created before `/app` opens). The landing page layers CSS-only motion on top of the Field Atlas look: chunky 3D press buttons (`.btn-pop`), a scrolling feature ticker, a galloping, turning hero panda (the rAF explorer rig, no CSS glide), flowing dashed routes, scroll-linked `.reveal` sections (`animation-timeline: view()` where supported, visible without it), bouncing sample-quiz options with Pippin reactions (study → lightbulb → celebration, tired on a miss) and confetti. All of it stops under `prefers-reduced-motion`.
- Account deletion runs through the `delete-account` Edge Function. It uses the service role to page through and remove the caller's Storage objects, then calls `delete_account_for(uid)` (SECURITY DEFINER, executable only by `service_role`, scoped to the authenticated caller). The RPC deletes the `public.users` row, cascading to profiles, islands, zones, quizzes, attempts, reviews and gem transactions, then deletes the `auth.users` row. The browser calling `delete_account()` is revoked. Accounts deleted from the Supabase dashboard or Admin API bypass the function; `scripts/cleanup-orphaned-storage.mjs` reports and removes those leftover `documents/<user-id>/` folders (dry run by default, `--delete` to remove).
- Every function returns JSON with the CORS headers on the actual response, not only on the preflight. A bare `Response.json()` works from curl but fails in the browser with “Failed to send a request to the Edge Function”. Product functions use `jsonResponse()` (`_shared/cors.ts`); `google-signin` builds the same headers but allows `GOOGLE_ALLOWED_ORIGINS` and never reflects an origin outside that list.
- Email delivery is the fragile part, not the credentials. Supabase's built-in mailer only reaches project team members, and Microsoft 365 rejects the Magic Link template; Resend SMTP is configured for the production project. The email code is now the only email sign-in path, so SMTP health matters for every email login.
- Never log auth tokens, cookies, document contents, or binary uploads.
- Keep the Storage bucket private.
- Do not expose service-role or Gemini secrets as `VITE_*`.
- Keep quiz generation cached per user and zone.
- Run the validation suite before deploying function changes.
- The frontend build and Supabase function deployment are independent; a web build cannot replace a database migration or function deployment.

## 10. Testing and performance

```powershell
npm run typecheck
npm run atlas:pippin    # rebuild pose atlases + src/lib/pose-atlas.ts from scripts/pippin-atlas/clips/*.json
npm run test:unit        # 54 Node unit tests (shuffle, motion, quiz feedback helpers, pose frame math/ticker, reviews, energy, uploads, explorer)
npm run test:functions   # 14 deterministic function tests (quiz validation + dashboard aggregation)
npm run test:db          # Postgres function tests: applies migrations, re-applies the newest twice, checks repeat/probe/submit/RLS + 6h window (Docker)
npm run test:e2e         # Playwright: 46 passed + 2 Google client-ID skips across desktop + mobile projects
```

Install the browser once with `npx playwright install chromium`. The Playwright suite has 23 tests per project on desktop and mobile: the public entry points, the unified email entry, the mocked email-code verification for new (onboarding) and returning (dashboard) accounts, the Google callback error paths (cancelled, unmatched state) and the full Google authorization-code flow with Google, the `google-signin` function and the token endpoint mocked, `tests/quiz-feedback.spec.ts` at 390x844 (right/wrong sheet, combo, XP count-up, result, retry-once failure), and `tests/pose-atlas.spec.ts` (390x844 + desktop: one visible pose, 0 long tasks, anchor drift ≤1px across idle→celebration→idle, encourage once→glow→spring back to idle, restart at frame 0, reduced-motion poster). The two Google client-ID tests read `VITE_GOOGLE_CLIENT_ID` from the shell or `.env.local` and skip the one that does not apply. `tests/quiz-feedback.spec.ts` records video for every run; acceptance screenshots/videos at 390x844 live in `reference/acceptance/quiz-feedback/` (kept untracked like the other reference artifacts). The `google-signin` handler itself was exercised locally with Deno against a stubbed Google token endpoint (origin, shape, claims, nonce and exchange errors).

Vite splits stable dependency groups into React/router, TanStack Query, Framer Motion, and icon chunks. Route pages are lazy-loaded so login and dashboard do not eagerly download upload, review, quiz, island, and profile screens.

Scalability notes:

- A learner's dashboard load makes one profile read, seven parallel reads, one bulk zone read and one bulk schedule read (about ten queries), regardless of how many islands they own; it used to add two queries per island. Island list and island detail fold the same rows in memory.
- Moving away from a tab and coming back makes no requests: the query cache is kept, focus refetching is off, and Supabase's visibility `SIGNED_IN` event no longer clears the cache.
- Asymmetric JWTs are verified locally in the Edge Function instead of calling GoTrue's `getUser` per request, which matters most when hundreds of users open the app together.
- `011_perf_indexes.sql` supplies the `zone_id` and ordered-`islands` indexes those bulk reads need. Deploy the Edge Functions after pulling because these are server-side changes.

Performance targets:

- initial HTML and CSS below 25 KB gzip each;
- initial JavaScript route payload below 250 KB gzip, excluding deferred route chunks;
- individual lazy route chunks below 150 KB gzip where practical;
- production builds must pass the typecheck.
