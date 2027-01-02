import { expect, test, type Page, type Route } from '@playwright/test';

// Long pixel sampling must not compete with Playwright's failure-only video encoder.
test.use({ video: 'off' });
test.skip(({ isMobile }) => Boolean(isMobile), 'this spec sets its own 390x844 viewport');

const USER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = new Date().toISOString();

const PROFILE = {
  userId: USER_ID,
  displayName: 'Ada',
  xp: 120,
  level: 2,
  currentStreak: 5,
  longestStreak: 7,
  lastStudyDate: '2026-12-22',
  energy: 5,
  energyLastRefill: NOW,
  energyRefillCost: 40,
  energyRefillUsedToday: false,
  gems: 12,
  streakFreezesAvailable: 1,
  dailyGoalMinutes: 20,
  todayStudySeconds: 0,
  timezone: 'Europe/London',
  reminderTime: '19:00',
  notificationsEnabled: false,
  onboarded: true,
};

const DASHBOARD = {
  profile: PROFILE,
  dailyQuests: [],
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
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
};

function fulfillJson(route: Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
  return route.fulfill({ status, headers: CORS_HEADERS, contentType: 'application/json', body: JSON.stringify(body) });
}

async function setupWelcomeBack(page: Page) {
  await page.route('https://js.hcaptcha.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.hcaptcha = {
        render: (el, params) => { if (params && params.callback) params.callback('test-captcha-token'); return 'test-widget'; },
        remove: () => {}, reset: () => {},
      };`,
    }),
  );
  await page.route('**/auth/v1/otp**', (route) => fulfillJson(route, 200, {}));
  await page.route('**/auth/v1/verify**', (route) =>
    fulfillJson(route, 200, {
      access_token: 'fake-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      refresh_token: 'fake-refresh-token',
      user: { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'learner@example.com', user_metadata: {} },
    }),
  );
  await page.route('**/functions/v1/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'profile') return fulfillJson(route, 200, PROFILE);
    if (fn === 'dashboard') return fulfillJson(route, 200, DASHBOARD);
    return fulfillJson(route, 200, {});
  });

  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  await page.getByTestId('button-continue-email').click();
  await expect(page.getByTestId('input-login-code')).toBeVisible();
  await page.getByTestId('input-login-code').fill('123456');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId('session-welcome')).toBeVisible();
}

test.describe('welcome-back streak stability at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the welcome-back streak canvas never drops to a blank frame for 60 seconds', async ({ page }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`);
    });

    await setupWelcomeBack(page);
    const canvas = page.locator('[data-testid="session-welcome"] [data-pose-atlas="streak"] canvas.pose-atlas-canvas');
    await expect(canvas).toHaveCount(1, { timeout: 10_000 });
    await expect(canvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
    await expect(canvas).toHaveAttribute('data-pose-frame', /^\d+$/);
    await page.waitForTimeout(1200);

    const result = await page.evaluate(
      ({ durationMs }) =>
        new Promise<{
          durationMs: number;
          samples: number;
          blankFrames: number;
          blankRuns: Array<{ atMs: number; forMs: number; frame: string; blend: string; opaque: number }>;
          minOpaque: number;
          framesSeen: number;
          blendsSeen: number;
          eventCount: number;
        }>((resolve) => {
          const target = document.querySelector<HTMLCanvasElement>(
            '[data-testid="session-welcome"] [data-pose-atlas="streak"] canvas.pose-atlas-canvas',
          );
          if (!target) throw new Error('welcome streak canvas not found');
          const root = target.closest<HTMLElement>('[data-pose-atlas]');
          const scratch = document.createElement('canvas');
          scratch.width = target.width;
          scratch.height = target.height;
          const scratchContext = scratch.getContext('2d', { willReadFrequently: true });
          if (!scratchContext) throw new Error('no 2d context for sampling');

          const startedAt = performance.now();
          let samples = 0;
          let blankFrames = 0;
          let minOpaque = Number.POSITIVE_INFINITY;
          let currentRunStart: number | null = null;
          let lastBlankAt = 0;
          const blankRuns: Array<{ atMs: number; forMs: number; frame: string; blend: string; opaque: number }> = [];
          const frames = new Set<string>();
          const blends = new Set<string>();
          let eventCount = 0;
          let timer = 0;

          const finish = () => {
            window.clearInterval(timer);
            if (currentRunStart !== null) {
              blankRuns.push({
                atMs: Math.round(currentRunStart),
                forMs: Math.round(lastBlankAt - currentRunStart),
                frame: target.dataset.poseFrame ?? '',
                blend: root?.dataset.poseBlend ?? target.dataset.poseBlend ?? '',
                opaque: 0,
              });
            }
            resolve({
              durationMs: Math.round(performance.now() - startedAt),
              samples,
              blankFrames,
              blankRuns,
              minOpaque: Number.isFinite(minOpaque) ? minOpaque : 0,
              framesSeen: frames.size,
              blendsSeen: blends.size,
              eventCount,
            });
          };

          const sample = () => {
            const t = performance.now() - startedAt;
            scratchContext.clearRect(0, 0, scratch.width, scratch.height);
            scratchContext.drawImage(target, 0, 0);
            const data = scratchContext.getImageData(0, 0, scratch.width, scratch.height).data;
            let opaque = 0;
            for (let i = 3; i < data.length; i += 4) {
              if (data[i] > 8) opaque += 1;
            }
            samples += 1;
            minOpaque = Math.min(minOpaque, opaque);
            const frame = target.dataset.poseFrame ?? '';
            const blend = root?.dataset.poseBlend ?? target.dataset.poseBlend ?? '';
            if (frame) frames.add(frame);
            if (blend) blends.add(blend);
            if (opaque < 80) {
              blankFrames += 1;
              if (currentRunStart === null) currentRunStart = t;
              lastBlankAt = t;
              eventCount += 1;
            } else if (currentRunStart !== null) {
              blankRuns.push({
                atMs: Math.round(currentRunStart),
                forMs: Math.max(1, Math.round(t - currentRunStart)),
                frame,
                blend,
                opaque,
              });
              currentRunStart = null;
            }
            if (t >= durationMs) finish();
          };

          timer = window.setInterval(sample, 50);
          sample();
        }),
      { durationMs: 60_000 },
    );

    console.log('WELCOME_STREAK_SAMPLE', JSON.stringify(result));
    expect(result.samples).toBeGreaterThan(600);
    expect(result.blankFrames, `blank frames: ${JSON.stringify(result.blankRuns)}`).toBe(0);
    expect(consoleErrors).toEqual([]);
  });

  test('a failed texture draw keeps the previous frame visible and reloads the texture', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
      const original = CanvasRenderingContext2D.prototype.drawImage;
      const state = window as unknown as { __failNextPoseDraw?: boolean };
      state.__failNextPoseDraw = false;
      CanvasRenderingContext2D.prototype.drawImage = function (...args: Parameters<CanvasRenderingContext2D['drawImage']>) {
        const source = args[0];
        if (state.__failNextPoseDraw && typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
          state.__failNextPoseDraw = false;
          throw new DOMException('simulated shared texture eviction', 'InvalidStateError');
        }
        return original.apply(this, args);
      } as CanvasRenderingContext2D['drawImage'];
    });

    await setupWelcomeBack(page);
    const selector = '[data-testid="session-welcome"] [data-pose-atlas="streak"] canvas.pose-atlas-canvas';
    const canvas = page.locator(selector);
    await expect(canvas).toHaveCount(1, { timeout: 10_000 });
    await expect(canvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
    await expect(canvas).toHaveAttribute('data-pose-frame', /^\d+$/);
    await page.waitForTimeout(600);

    const before = await page.evaluate(
      ({ selector }) => {
        const target = document.querySelector<HTMLCanvasElement>(selector)!;
        const root = target.closest<HTMLElement>('[data-pose-atlas]')!;
        const scratch = document.createElement('canvas');
        scratch.width = target.width;
        scratch.height = target.height;
        const context = scratch.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(target, 0, 0);
        const data = context.getImageData(0, 0, scratch.width, scratch.height).data;
        let opaque = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 8) opaque += 1;
        return { opaque, frame: target.dataset.poseFrame ?? '', reloads: Number(root.dataset.poseReloads ?? 0) };
      },
      { selector },
    );
    expect(before.opaque).toBeGreaterThan(1000);
    expect(before.reloads).toBe(0);

    const during = await page.evaluate(
      ({ selector }) =>
        new Promise<{ minOpaque: number; reloads: number; frames: string[]; blends: number }>((resolve) => {
          const target = document.querySelector<HTMLCanvasElement>(selector)!;
          const root = target.closest<HTMLElement>('[data-pose-atlas]')!;
          const scratch = document.createElement('canvas');
          scratch.width = target.width;
          scratch.height = target.height;
          const context = scratch.getContext('2d', { willReadFrequently: true })!;
          (window as unknown as { __failNextPoseDraw?: boolean }).__failNextPoseDraw = true;
          let minOpaque = Number.POSITIVE_INFINITY;
          let maxReloads = 0;
          let blends = 0;
          const frames = new Set<string>();
          const started = performance.now();
          const timer = window.setInterval(() => {
            context.clearRect(0, 0, scratch.width, scratch.height);
            context.drawImage(target, 0, 0);
            const data = context.getImageData(0, 0, scratch.width, scratch.height).data;
            let opaque = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] > 8) opaque += 1;
            minOpaque = Math.min(minOpaque, opaque);
            maxReloads = Math.max(maxReloads, Number(root.dataset.poseReloads ?? 0));
            const frame = target.dataset.poseFrame ?? '';
            if (frame) frames.add(frame);
            if (root.dataset.poseBlend) blends += 1;
            if (performance.now() - started >= 1200) {
              window.clearInterval(timer);
              resolve({ minOpaque, reloads: maxReloads, frames: [...frames], blends });
            }
          }, 25);
        }),
      { selector },
    );

    expect(during.minOpaque, 'previous frame must stay visible while the texture reloads').toBeGreaterThan(1000);
    expect(during.reloads).toBeGreaterThanOrEqual(1);
    expect(during.frames.length).toBeGreaterThan(0);
    await expect(canvas).toHaveCSS('opacity', '1');
    const resumedFrame = Number(await canvas.getAttribute('data-pose-frame'));
    await page.waitForTimeout(350);
    expect(Number(await canvas.getAttribute('data-pose-frame'))).not.toBe(resumedFrame);
  });
});
