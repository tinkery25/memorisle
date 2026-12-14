import { expect, test } from '@playwright/test';

test('login screen renders the Memorisle entry point', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: /Make your|Return to your map/i }).first()).toBeVisible();
  await expect(page.getByTestId('tab-signin')).toBeVisible();
  await expect(page.getByTestId('tab-signup')).toBeVisible();
  await expect(page.getByTestId('input-login-email')).toBeVisible();
  await expect(page.getByTestId('input-login-password')).toBeVisible();
  await expect(page.getByTestId('button-login')).toBeVisible();
  await expect(page.getByTestId('button-use-code')).toBeVisible();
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
  await expect(page.getByTestId('link-not-found-upload')).toBeVisible();

  await page.getByTestId('link-not-found-home').click();
  await expect(page).toHaveURL(/\/login$/);
});

test('the reviews route is protected', async ({ page }) => {
  await page.goto('/reviews');

  await expect(page.getByTestId('tab-signin')).toBeVisible();
});

