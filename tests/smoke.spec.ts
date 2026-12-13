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

test('unknown routes render the not-found page', async ({ page }) => {
  await page.goto('/this-route-does-not-exist');

  await expect(page.getByText(/not found|does not exist|off the map/i).first()).toBeVisible();
});

test('the reviews route is protected', async ({ page }) => {
  await page.goto('/reviews');

  await expect(page.getByTestId('tab-signin')).toBeVisible();
});
