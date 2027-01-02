import { expect, test } from '@playwright/test';

// One viewport is enough for the landing CTA replay contract.
test.use({ video: 'off', viewport: { width: 390, height: 844 } });
test.skip(({ isMobile }) => Boolean(isMobile), 'this spec sets its own 390x844 viewport');

const CTA_BUTTON = '[data-testid="button-replay-landing-pippin"]';
const CTA_ROOT = `${CTA_BUTTON} [data-pose-atlas="celebration"]`;
const CTA_CANVAS = `${CTA_ROOT} canvas.pose-atlas-canvas`;

test('landing CTA celebration replays only in view and restarts on click/tap', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const button = page.locator(CTA_BUTTON);
  await expect(button).toBeVisible({ timeout: 15_000 });
  await button.scrollIntoViewIfNeeded();
  const root = page.locator(CTA_ROOT);
  const canvas = page.locator(CTA_CANVAS);
  await expect(canvas).toHaveCount(1, { timeout: 10_000 });
  await expect(canvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
  await expect(canvas).toHaveAttribute('data-pose-frame', /^\d+$/);

  // The 3s celebration plays once and holds its final frame.
  await expect(root).toHaveAttribute('data-pose-done', 'true', { timeout: 7000 });
  await expect(canvas).toHaveAttribute('data-pose-frame', '29');

  // Leaving the viewport cancels the 5s replay timer: no replay off-screen.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(5600);
  await expect(root).toHaveAttribute('data-pose-done', 'true');
  await expect(canvas).toHaveAttribute('data-pose-frame', '29');

  // Returning gives a fresh in-view interval, then the replay starts at frame 0.
  await button.scrollIntoViewIfNeeded();
  await expect(root).toHaveAttribute('data-pose-done', 'false', { timeout: 7000 });
  await expect(canvas).toHaveAttribute('data-pose-frame', /^[0-5]$/);
  await expect(root).toHaveAttribute('data-pose-done', 'true', { timeout: 6000 });

  // Tap/click on Pippin restarts the once pose immediately from frame 0.
  await button.click();
  await expect(root).toHaveAttribute('data-pose-done', 'false', { timeout: 1500 });
  await expect.poll(async () => Number(await canvas.getAttribute('data-pose-frame')), { timeout: 1500 }).toBeLessThan(5);
});
