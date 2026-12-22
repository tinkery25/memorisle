import { expect, test } from '@playwright/test';

test('login splash runs on one timeline and stops its dashes before the exit slide', async ({ page }) => {
  test.setTimeout(30_000);
  await page.goto('/login');
  await page.waitForSelector('[data-testid="auth-intro"]', { timeout: 10_000 });
  const startedAt = Date.now();
  const timeline = await page.evaluate(
    () =>
      new Promise<{
        samples: Array<{ t: number; dash: number; exitPercent: number }>;
        cssAnimations: string[];
        goneAt: number;
      }>((resolve) => {
        const t0 = performance.now();
        const samples: Array<{ t: number; dash: number; exitPercent: number }> = [];
        const animations = new Set<string>();
        const tick = () => {
          const el = document.querySelector<HTMLElement>('[data-testid="auth-intro"]');
          if (!el) {
            resolve({ samples, cssAnimations: [...animations], goneAt: performance.now() - t0 });
            return;
          }
          for (const node of el.querySelectorAll<HTMLElement>('*')) {
            const name = getComputedStyle(node).animationName;
            if (name && name !== 'none') animations.add(name);
          }
          const route = el.querySelector<SVGPathElement>('.auth-intro-route');
          const match = el.style.transform.match(/translate3d\(0(?:px)?,\s*(-?[\d.]+)%/);
          samples.push({
            t: performance.now() - t0,
            dash: route ? Number(route.style.strokeDashoffset || 0) : 0,
            exitPercent: match ? Number(match[1]) : 0,
          });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  const goneAfter = Date.now() - startedAt;
  expect(timeline.cssAnimations).toEqual([]);
  expect(timeline.samples.some((s) => s.exitPercent < -1)).toBe(true);
  const exitStart = timeline.samples.find((s) => s.exitPercent < -1)?.t ?? Infinity;
  const lastDash = Math.max(...timeline.samples.filter((s) => Math.abs(s.dash) > 0.001).map((s) => s.t));
  // The looping dashes finish before the hold and exit; the exit never cuts one.
  expect(timeline.samples.filter((s) => s.exitPercent < -0.01 && Math.abs(s.dash) > 0.001)).toHaveLength(0);
  expect(exitStart - lastDash).toBeGreaterThan(300);
  // Journey (~1.8 s) + 400 ms hold + 550 ms exit, plus lazy-mount lead time.
  expect(goneAfter).toBeGreaterThan(2200);
  expect(goneAfter).toBeLessThan(3300);
});

test('prefers-reduced-motion skips the splash and collapses CSS animation and transition durations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  await expect(page.getByTestId('input-login-email')).toBeVisible();
  await expect(page.locator('[data-testid="auth-intro"]')).toHaveCount(0);
  const durations = await page.evaluate(() => {
    const pulse = document.createElement('div');
    pulse.className = 'animate-pulse';
    const spin = document.createElement('div');
    spin.className = 'animate-spin';
    const bar = document.createElement('div');
    bar.className = 'transition-[width] duration-700 ease-out';
    document.body.append(pulse, spin, bar);
    const read = {
      pulseDuration: getComputedStyle(pulse).animationDuration,
      pulseIterations: getComputedStyle(pulse).animationIterationCount,
      spinDuration: getComputedStyle(spin).animationDuration,
      widthTransition: getComputedStyle(bar).transitionDuration,
    };
    pulse.remove();
    spin.remove();
    bar.remove();
    return read;
  });
  const tiny = (value: string) => Number.parseFloat(value) <= 0.001;
  expect(tiny(durations.pulseDuration)).toBe(true);
  expect(durations.pulseIterations).toBe('1');
  expect(tiny(durations.spinDuration)).toBe(true);
  expect(tiny(durations.widthTransition)).toBe(true);
});
