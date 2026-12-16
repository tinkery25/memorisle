import { expect, test } from '@playwright/test';

test('the public landing page explains the product and hosts a sample quiz', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Stop rereading/i })).toBeVisible();
  await expect(page).toHaveTitle(/study islands/i);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://memorisle.com/');
  await expect(page.getByTestId('link-hero-start')).toBeVisible();
  // Search-engine ownership tags must stay on the landing document.
  await expect(page.locator('meta[name="google-site-verification"]')).toHaveAttribute('content', 'RQsMl7RB08PXgZBhSAM52TkZpFh2oD0tVB5_7ZiMeC8');
  await expect(page.locator('meta[name="msvalidate.01"]')).toHaveAttribute('content', 'F3F375BE1C31CEF87B756E9670ECBCA7');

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

test('the signup link opens the login page in signup mode', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('link-hero-start').click();

  await expect(page).toHaveURL(/\/login\?mode=signup$/);
  await expect(page.getByRole('heading', { name: /your map\./i }).first()).toBeVisible();
});

test('login screen renders the Memorisle entry point', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: /Make your|Return to your map/i }).first()).toBeVisible();
  await expect(page.getByTestId('tab-signin')).toBeVisible();
  await expect(page.getByTestId('tab-signup')).toBeVisible();
  await expect(page.getByTestId('input-login-email')).toBeVisible();
  await expect(page.getByTestId('input-login-password')).toBeVisible();
  await expect(page.getByTestId('button-login')).toBeVisible();
  await expect(page.getByTestId('button-use-code')).toBeVisible();
  // The approved wordmark replaces the plain text beside the panda tile.
  await expect(page.locator('img[src="/wordmark.png"]:visible, img[src="/wordmark-light.png"]:visible').first()).toBeVisible();

  // iPhone Safari zooms the whole page when a focused field is under 16px and
  // keeps that zoom after navigating into the app, so phone fields stay >= 16px.
  if ((page.viewportSize()?.width ?? 1280) <= 767) {
    for (const id of ['input-login-email', 'input-login-password']) {
      const fontSize = await page.getByTestId(id).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
      expect(fontSize).toBeGreaterThanOrEqual(16);
    }
  }
});

test('the email-code path moves to a six-digit code step', async ({ page }) => {
  await page.route('**/auth/v1/otp**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );

  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  await page.getByTestId('button-use-code').click();

  await expect(page.getByTestId('input-login-code')).toBeVisible();
  await expect(page.getByTestId('button-verify-code')).toBeDisabled();
  await expect(page.getByTestId('button-resend-code')).toContainText(/Resend in/i);
  await expect(page.getByText('learner@example.com')).toBeVisible();
});

test('an unknown route lands on the lost-panda 404 and can go back home', async ({ page }) => {
  await page.goto('/this-island-does-not-exist');

  await expect(page.getByText(/off the map/i).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /This island isn.t on the map/i })).toBeVisible();
  await expect(page.locator('.panda--lost')).toBeVisible();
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

  await expect(page.getByTestId('tab-signin')).toBeVisible();
});
