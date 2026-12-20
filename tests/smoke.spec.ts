import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

/** Vite only exposes VITE_* to the browser, so the tests read them from disk. */
function envValue(name: string): string {
  if (process.env[name]) return process.env[name] as string;
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find((entry) => entry.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

/**
 * Replaces the real hCaptcha script (loaded when VITE_HCAPTCHA_SITE_KEY is
 * set in .env.local) with a stub that immediately returns a test token, so
 * OTP/Google flows can be exercised headlessly.
 */
async function stubCaptcha(page: Page) {
  await page.route('https://js.hcaptcha.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.hcaptcha = {
        render: (el, params) => { if (params && params.callback) params.callback('test-captcha-token'); return 'test-widget'; },
        remove: () => {},
        reset: () => {},
      };`,
    }),
  );
}

/**
 * Mocks a successful email-code sign-in so the new-account and returning-account
 * destinations can be checked without touching Supabase.
 */
async function mockOtpSignIn(page: Page, onboarded: boolean) {
  await stubCaptcha(page);
  const userId = '00000000-0000-4000-8000-000000000001';
  const now = new Date().toISOString();
  const profile = {
    userId,
    displayName: onboarded ? 'Oga' : null,
    xp: 0,
    level: 1,
    currentStreak: 0,
    longestStreak: 0,
    lastStudyDate: null,
    energy: 5,
    energyLastRefill: now,
    energyRefillCost: 40,
    energyRefillUsedToday: false,
    gems: 0,
    streakFreezesAvailable: 1,
    dailyGoalMinutes: 20,
    todayStudySeconds: 0,
    timezone: 'Europe/London',
    reminderTime: '19:00',
    notificationsEnabled: false,
    onboarded,
  };
  await page.route('**/auth/v1/otp**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/auth/v1/verify**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'fake-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'fake-refresh-token',
        user: { id: userId, aud: 'authenticated', role: 'authenticated', email: 'learner@example.com', user_metadata: {} },
      }),
    }),
  );
  await page.route('**/functions/v1/**', (route) => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'profile') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(profile) });
    }
    if (fn === 'dashboard') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          profile,
          dailyQuests: [
            { id: 'q1', key: 'complete_zone', title: 'Finish one quiz', description: 'Complete any zone quiz today.', target: 1, progress: 0, rewardGems: 5, claimed: false },
            { id: 'q2', key: 'high_score', title: 'Score 80% or higher', description: 'Show that the idea really landed.', target: 1, progress: 0, rewardGems: 5, claimed: false },
            { id: 'q3', key: 'review_zone', title: 'Clear a review', description: 'Practise a zone you have already tried.', target: 1, progress: 0, rewardGems: 5, claimed: false },
          ],
          streakWeek: Array.from({ length: 7 }, (_, index) => ({
            date: `2026-12-${String(11 + index).padStart(2, '0')}`,
            studied: false,
            frozen: false,
            today: index === 6,
          })),
          islands: [],
          dueReviews: [],
          recentActivity: [],
          studyGoalProgress: 0,
        }),
      });
    }
    if (fn === 'energy-refill') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ energy: 5, energyLastRefill: now, nextRefillAt: null }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

async function submitEmailCode(page: Page) {
  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  await page.getByTestId('button-continue-email').click();
  await page.getByTestId('input-login-code').fill('123456');
  await expect(page).toHaveURL(/\/app$/);
}


test('the public landing page explains the product and hosts a sample quiz', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Stop rereading/i })).toBeVisible();
  await expect(page).toHaveTitle(/study islands/i);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://memorisle.com/');
  await expect(page.getByTestId('link-hero-start')).toBeVisible();
  // Search-engine ownership tags must stay on the landing document.
  await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute('content', 'Mpf5hAqBYWPfzKxJzZ0yOUMX3Sh-mjSlgWkTtRm4UVA');
  await expect(page.locator('meta[name="msvalidate.01"]')).toHaveAttribute('content', 'CB79E5BA86051D1BCD2752DA7EC2647E');

  // The swash wordmark sits beside the panda tile in the header.
  await expect(page.locator('header img[src="/wordmark.png"]')).toBeVisible();

  const quiz = page.getByTestId('sample-quiz');
  await expect(quiz).toBeVisible();
  await page.getByTestId('sample-option-1').click();
  await expect(quiz.getByText(/That is it\./)).toBeVisible();
  await page.getByTestId('sample-next').click();
  await expect(quiz.getByText(/Which activity is active recall\?/)).toBeVisible();
});

test('the supporting public pages are reachable without signing in', async ({ page }) => {
  for (const [path, title, heading] of [
    ['/about', /About Memorisle/i, /Studying should feel like going somewhere/i],
    ['/privacy', /Privacy Policy/i, /Your notes are yours/i],
    ['/terms', /Terms of Use/i, /A small app with/i],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://memorisle.com${path}`);
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
  }
});

test('the start link opens the unified email sign-in', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('link-hero-start').click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('button-continue-email')).toBeVisible();
  await expect(page.getByTestId('button-continue-google')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Where should we send your code/i }).first()).toBeVisible();
  // One door for new and returning learners: no password field and no mode tabs.
  await expect(page.getByTestId('input-login-password')).toHaveCount(0);
  await expect(page.getByTestId('tab-signup')).toHaveCount(0);
});

test('login screen renders the Memorisle entry point', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: /Where should we send your code/i }).first()).toBeVisible();
  await expect(page.getByTestId('input-login-email')).toBeVisible();
  await expect(page.getByTestId('button-continue-email')).toBeVisible();
  await expect(page.getByTestId('button-continue-google')).toBeVisible();
  await expect(page.getByTestId('button-continue-google')).toContainText(/Continue with Google/i);
  // No Apple button until that provider is added later.
  await expect(page.getByText(/Continue with Apple/i)).toHaveCount(0);
  // The approved wordmark sits beside the panda tile.
  await expect(page.locator('img[src="/wordmark.png"]:visible, img[src="/wordmark-light.png"]:visible').first()).toBeVisible();

  // iPhone Safari zooms the whole page when a focused field is under 16px and
  // keeps that zoom after navigating into the app, so phone fields stay >= 16px.
  if ((page.viewportSize()?.width ?? 1280) <= 767) {
    const fontSize = await page
      .getByTestId('input-login-email')
      .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    expect(fontSize).toBeGreaterThanOrEqual(16);
  }
});

test('Continue with Email sends a code and moves to the six-digit step', async ({ page }) => {
  await stubCaptcha(page);
  const otpRequests: string[] = [];
  let releaseOtp: () => void = () => {};
  const otpGate = new Promise<void>((resolve) => {
    releaseOtp = resolve;
  });
  await page.route('**/auth/v1/otp**', async (route) => {
    otpRequests.push(route.request().postData() ?? '');
    await otpGate;
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  const emailButton = page.getByTestId('button-continue-email');
  await emailButton.click();

  // The email button uses the same forge track + stamp as every other action.
  await expect(emailButton).toHaveAttribute('data-phase', 'working');
  await expect(emailButton).toContainText(/Sending your code/i);
  releaseOtp();
  await expect(emailButton).toHaveAttribute('data-phase', 'done');
  await expect(emailButton).toContainText(/Code sent/i);

  await expect(page.getByTestId('input-login-code')).toBeVisible();
  await expect(page.getByTestId('button-verify-code')).toBeDisabled();
  await expect(page.getByTestId('button-resend-code')).toContainText(/Resend in/i);
  await expect(page.getByText('learner@example.com').first()).toBeVisible();
  // New and returning emails use the same request, with account creation allowed.
  expect(otpRequests.length).toBeGreaterThan(0);
  expect(otpRequests[0]).toMatch(/"create_user":true/);
});

test('a verified code takes a new account through onboarding', async ({ page }) => {
  await mockOtpSignIn(page, false);
  await submitEmailCode(page);

  await expect(page.getByTestId('onboarding-card')).toBeVisible();
  // Pippin asks one question at a time: name, daily minutes, reminder time.
  await page.getByTestId('button-onboarding-continue').click();
  await expect(page.getByText(/what do you want me to call you/i)).toBeVisible({ timeout: 15000 });
  await page.getByTestId('input-onboarding-name').fill('Ada');
  await page.getByTestId('button-onboarding-continue').click();
  await page.getByTestId('onboarding-goal-10').click();
  await page.getByTestId('button-onboarding-continue').click();
  await page.getByTestId('button-reminder-19:00').click();
  await page.getByTestId('button-onboarding-continue').click();
  await expect(page.getByText(/Lovely, Ada/i)).toBeVisible();
  await page.getByTestId('button-onboarding-save').click();
  // The mocked profile endpoint never reflects the save, so the card stays;
  // the forge stamp proves the save completed (in the app the refetched
  // profile closes onboarding).
  await expect(page.getByTestId('button-onboarding-save')).toHaveAttribute('data-phase', 'done');
});

test('a verified code signs a returning account straight in', async ({ page }) => {
  await mockOtpSignIn(page, true);
  await submitEmailCode(page);

  await expect(page.getByRole('heading', { name: /Welcome back,\s*Oga/i })).toBeVisible();
  await expect(page.getByTestId('onboarding-card')).toHaveCount(0);
});

const googleClientId = envValue('VITE_GOOGLE_CLIENT_ID');

test('Continue with Google explains when the build has no client ID', async ({ page }) => {
  test.skip(Boolean(googleClientId), 'This build has VITE_GOOGLE_CLIENT_ID, so the flow starts instead.');
  await page.goto('/login');
  await page.getByTestId('button-continue-google').click();

  await expect(page.getByTestId('text-login-error')).toContainText(/VITE_GOOGLE_CLIENT_ID/);
});

test('a cancelled Google sign-in returns to the form with a message', async ({ page }) => {
  await page.goto('/login?error=access_denied&state=whatever');

  await expect(page.getByTestId('text-login-error')).toContainText(/cancelled/i);
  await expect(page).toHaveURL(/\/login$/);
});

test('a Google callback without a matching request is rejected', async ({ page }) => {
  await page.goto('/login?code=abc123&state=not-the-stored-state');

  await expect(page.getByTestId('text-login-error')).toContainText(/expired/i);
  await expect(page).toHaveURL(/\/login$/);
});

test('Continue with Google signs in on this origin', async ({ page }) => {
  test.skip(!googleClientId, 'Set VITE_GOOGLE_CLIENT_ID (in the shell that starts the tests) to run the Google code flow.');

  await mockOtpSignIn(page, false);
  let authorizeParams: URLSearchParams | null = null;
  await page.route('https://accounts.google.com/o/oauth2/v2/auth**', (route) => {
    const requestUrl = new URL(route.request().url());
    authorizeParams = requestUrl.searchParams;
    const state = requestUrl.searchParams.get('state') ?? '';
    const origin = new URL(page.url()).origin;
    const back = `${origin}/login?code=test-code&state=${encodeURIComponent(state)}`;
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><script>location.replace(${JSON.stringify(back)});</script>`,
    });
  });
  const functionBodies: string[] = [];
  let releaseGoogle: () => void = () => {};
  const googleGate = new Promise<void>((resolve) => {
    releaseGoogle = resolve;
  });
  await page.route('**/functions/v1/google-signin', async (route) => {
    functionBodies.push(route.request().postData() ?? '');
    await googleGate;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ idToken: 'fake-google-id-token' }) });
  });
  const tokenBodies: string[] = [];
  await page.route('**/auth/v1/token**', (route) => {
    tokenBodies.push(route.request().postData() ?? '');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'fake-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'fake-refresh-token',
        user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'learner@example.com', user_metadata: {} },
      }),
    });
  });

  await page.goto('/login');
  const origin = new URL(page.url()).origin;
  const googleButton = page.getByTestId('button-continue-google');
  await googleButton.click();

  // Back on /login with the code: the Google button runs the forge sequence
  // (pencil route → lock opens → check stamp) while the code is exchanged.
  await expect(googleButton).toHaveAttribute('data-phase', 'working');
  await expect(googleButton).toContainText(/Finishing Google sign-in/i);
  releaseGoogle();
  await expect(googleButton).toHaveAttribute('data-phase', 'done');
  await expect(googleButton).toContainText(/You.re in/i);
  await expect(page).toHaveURL(/\/app$/, { timeout: 20000 });
  expect(authorizeParams?.get('client_id')).toBe(googleClientId);
  expect(authorizeParams?.get('redirect_uri')).toBe(`${origin}/login`);
  expect(authorizeParams?.get('response_type')).toBe('code');
  expect(authorizeParams?.get('code_challenge_method')).toBe('S256');
  expect(authorizeParams?.get('prompt')).toBe('select_account');
  expect(authorizeParams?.get('scope')).toBe('openid email profile');
  expect(authorizeParams?.get('nonce')).toMatch(/^[a-f0-9]{64}$/);
  expect(functionBodies[0]).toContain('"code":"test-code"');
  expect(functionBodies[0]).toMatch(/"codeVerifier":"[A-Za-z0-9\-._~]{43,128}"/);
  expect(tokenBodies[0]).toContain('"id_token":"fake-google-id-token"');
  expect(tokenBodies[0]).toMatch(/"nonce":"[A-Za-z0-9\-_]{20,}"/);
  await expect(page.getByTestId('onboarding-card')).toBeVisible();
});

test('an unknown route lands on the tired-pippin 404 and can go back home', async ({ page }) => {
  await page.goto('/this-island-does-not-exist');

  await expect(page.getByText(/off the map/i).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /This island isn.t on the map/i })).toBeVisible();
  await expect(page.locator('.panda--tired')).toBeVisible();
  await expect(page.getByText('/this-island-does-not-exist')).toBeVisible();
  await expect(page.getByTestId('link-not-found-home')).toBeVisible();
  await expect(page.getByTestId('link-not-found-app')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('header img[src="/wordmark.png"]')).toBeVisible();

  await page.getByTestId('link-not-found-home').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Stop rereading/i })).toBeVisible();
});

test('the app area is protected', async ({ page }) => {
  await page.goto('/app/reviews');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('button-continue-email')).toBeVisible();
});
