import { expect, test, type Page } from '@playwright/test';

// Long-task sampling shouldn't compete with Playwright's failure-only video encoder.
test.use({ video: 'off' });
// This spec sets 390x844 and 1280x900 explicitly, so the mobile-chrome device
// project would only repeat the same viewports; run it once in chromium.
test.skip(({ isMobile }) => Boolean(isMobile), 'pose atlas spec sets explicit mobile and desktop viewports');

/**
 * Pose-atlas acceptance (batches 1 and 2) at 390x844 and desktop:
 * - exactly one pose visible at a time after each swap,
 * - 0 long tasks while switching idle -> lightbulb -> celebration -> idle and
 *   playing reassure,
 * - body anchor moves at most 1 px across idle/lightbulb/celebration/reassure,
 * - lightbulb plays once, holds its last frame, returns to idle rest on onDone,
 * - quiz wrong answer: reassure plays with code glow, finishes, returns to idle,
 * - every ambient screen (welcome-back welcome/streak, onboarding
 *   welcome/study, 404 tired) still animates after 10 seconds.
 */

const USER_ID = '00000000-0000-4000-8000-000000000001';
const ZONE_ID = 'zone-e2e';
const ISLAND_ID = 'island-e2e';
const QUIZ_ID = 'quiz-e2e';
const LETTERS = ['A', 'B', 'C', 'D'] as const;

const QUESTIONS = Array.from({ length: 10 }, (_, index) => {
  const number = index + 1;
  const correctIndex = index % 4;
  const options = LETTERS.map((letter) => `Question ${number} option ${letter}`);
  return {
    id: `q-${number}`,
    prompt: `Question ${number}: which idea sticks?`,
    options,
    correctText: options[correctIndex],
    wrongText: options[(correctIndex + 1) % 4],
    explanation: `Explanation for question ${number}.`,
  };
});

const NOW = new Date().toISOString();
const PROFILE = {
  userId: USER_ID,
  displayName: 'Ada',
  xp: 120,
  level: 2,
  currentStreak: 2,
  longestStreak: 4,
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

const ZONE = {
  id: ZONE_ID,
  islandId: ISLAND_ID,
  zoneOrder: 1,
  title: 'Cell respiration',
  chunkText: 'Glycolysis splits glucose into pyruvate.',
  status: 'available',
  unlockThreshold: 70,
  masteryScore: 0,
  nextReviewDate: null,
  reviewDue: false,
};

const ISLAND = {
  id: ISLAND_ID,
  title: 'Biology',
  fileType: 'pdf',
  fileUrl: null,
  extractedText: null,
  extractedTextConfidence: null,
  extractedTextWords: null,
  textReviewed: true,
  totalZones: 2,
  masteredZones: 0,
  progressPercentage: 0,
  createdAt: NOW,
  nextReviewDue: null,
  zones: [ZONE, { ...ZONE, id: 'zone-e2e-2', zoneOrder: 2, title: 'Photosynthesis', status: 'locked' }],
};

const QUIZ = {
  id: QUIZ_ID,
  zoneId: ZONE_ID,
  questions: QUESTIONS.map(({ id, prompt, options }) => ({ id, prompt, options })),
};

type ReviewDue = {
  zoneId: string;
  islandId: string;
  islandTitle: string;
  zoneTitle: string;
  nextReviewDate: string;
  masteryScore: number;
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
  dueReviews: [] as ReviewDue[],
  recentActivity: [],
  studyGoalProgress: 0,
};

const REVIEW_DUE: ReviewDue = {
  zoneId: ZONE_ID,
  islandId: ISLAND_ID,
  islandTitle: 'Biology',
  zoneTitle: 'Cell respiration',
  nextReviewDate: NOW,
  masteryScore: 80,
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
};

function fulfillJson(route: import('@playwright/test').Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
  return route.fulfill({ status, headers: CORS_HEADERS, contentType: 'application/json', body: JSON.stringify(body) });
}

function optionByText(page: Page, text: string) {
  return page.locator('[data-testid^="button-option-"]').filter({ hasText: text });
}

async function setupQuizApp(
  page: Page,
  profile = PROFILE,
  options: { checkDelayMs?: number; dueReviews?: ReviewDue[] } = {},
) {
  const dashboard = {
    ...DASHBOARD,
    profile,
    ...(options.dueReviews ? { dueReviews: options.dueReviews } : {}),
  };
  let checkRequests = 0;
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
  await page.route('**/rest/v1/rpc/get_quiz_access**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    const body = route.request().postDataJSON() as { p_zone_id?: string };
    return fulfillJson(route, 200, {
      zoneId: body.p_zone_id ?? ZONE_ID,
      isFirstAttempt: true,
      energy: profile.energy,
      energyMax: 5,
      gems: profile.gems,
      freeScoreThresholdPct: 70,
      firstAttemptEnergyCost: 1,
      zeroEnergyXpMultiplier: 0.5,
      zeroEnergyQuizGems: 0,
      mode: 'first_attempt',
      showOutOfEnergy: profile.energy < 1,
      showCostBriefing: profile.energy >= 1,
      nextRefillAt: null,
      refill: {
        cost: 40,
        usedToday: false,
        canAfford: profile.gems >= 40,
        missingGems: Math.max(0, 40 - profile.gems),
        available: profile.energy > 0 && profile.energy < 5 && profile.gems >= 40,
      },
    });
  });
  await page.route('**/rest/v1/rpc/check_quiz_answer**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    if (options.checkDelayMs && checkRequests === 0) {
      checkRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, options.checkDelayMs));
    }
    const body = route.request().postDataJSON() as { p_question_index: number; p_selected: string };
    const question = QUESTIONS[body.p_question_index];
    return fulfillJson(route, 200, {
      isCorrect: body.p_selected === question.correctText,
      correctText: question.correctText,
      explanation: question.explanation,
    });
  });
  await page.route('**/functions/v1/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    if (fn === 'profile') return fulfillJson(route, 200, profile);
    if (fn === 'dashboard') return fulfillJson(route, 200, dashboard);
    if (fn === 'zone-detail') return fulfillJson(route, 200, ZONE);
    if (fn === 'island-detail') return fulfillJson(route, 200, ISLAND);
    if (fn === 'zone-quiz') return fulfillJson(route, 200, QUIZ);
    return fulfillJson(route, 200, {});
  });

  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  await page.getByTestId('button-continue-email').click();
  await expect(page.getByTestId('input-login-code')).toBeVisible();
  await page.getByTestId('input-login-code').fill('123456');
  await expect(page).toHaveURL(/\/app$/);
}

async function waitForPoseCanvas(page: Page, pose: string) {
  const canvas = page.locator(`[data-pippin-layer="${pose}"] canvas.pose-atlas-canvas`);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
  await expect(canvas).toHaveAttribute('data-pose-frame', /^\d+$/);
}

async function waitForAmbientCanvas(page: Page, selector: string) {
  const canvas = page.locator(selector);
  await expect(canvas).toHaveCount(1, { timeout: 10_000 });
  await expect(canvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
  await expect(canvas).toHaveAttribute('data-pose-frame', /^\d+$/);
  return canvas;
}

type PoseSample = { t: number; frame: number; blend: string };

async function samplePoseCanvas(page: Page, selector: string, durationMs = 10_000): Promise<PoseSample[]> {
  return page.evaluate(
    ({ selector, durationMs }) =>
      new Promise<PoseSample[]>((resolve) => {
        const target = document.querySelector<HTMLCanvasElement>(selector);
        if (!target) {
          resolve([]);
          return;
        }
        const root = target.closest<HTMLElement>('[data-pose-atlas]');
        const startedAt = performance.now();
        const seen: PoseSample[] = [];
        const tick = () => {
          const t = performance.now() - startedAt;
          seen.push({
            t: Math.round(t),
            frame: Number(target.dataset.poseFrame ?? -1),
            blend: target.dataset.poseBlend || root?.dataset.poseBlend || '',
          });
          if (t < durationMs) requestAnimationFrame(tick);
          else resolve(seen);
        };
        requestAnimationFrame(tick);
      }),
    { selector, durationMs },
  );
}

function expectLoopingSamples(samples: PoseSample[], options: { expectBlend?: boolean; durationMs?: number } = {}) {
  const durationMs = options.durationMs ?? 10_000;
  expect(samples.length, 'rAF samples collected').toBeGreaterThan(100);
  const last = samples.at(-1);
  expect(last?.t).toBeGreaterThanOrEqual(durationMs - 50);
  const afterFive = samples.filter((sample) => sample.t >= durationMs / 2);
  expect(afterFive.length).toBeGreaterThan(50);
  const laterFrames = afterFive.map((sample) => sample.frame);
  expect(new Set(laterFrames).size).toBeGreaterThanOrEqual(10);
  expect(new Set(samples.map((sample) => sample.frame)).size).toBeGreaterThanOrEqual(20);
  expect(laterFrames.some((frame, index) => index > 0 && frame !== laterFrames[index - 1])).toBe(true);
  expect(samples.every((sample) => sample.frame >= 0)).toBe(true);
  if (options.expectBlend) {
    expect(samples.some((sample) => sample.blend.length > 0), 'seam cross-fade should draw blended frames').toBe(true);
    expect(samples.some((sample) => sample.blend.length === 0), 'regular forward frames should also be drawn').toBe(true);
  }
}

/** Exactly one layer is visibly opaque (after the spring cross-fade settles). */
async function expectSingleVisiblePose(page: Page, pose: string) {
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', pose);
  await expect
    .poll(
      async () =>
        page.locator('[data-pippin-layer]').evaluateAll((layers) =>
          layers
            .filter((layer) => {
              const style = getComputedStyle(layer);
              return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.02;
            })
            .map((layer) => layer.getAttribute('data-pippin-layer')),
        ),
      { timeout: 6000 },
    )
    .toEqual([pose]);
  await expect(page.locator('[data-pippin-layer][data-active="true"]')).toHaveCount(1);
}

/** Screen/document position of the shared body anchor (torso centre x, feet baseline y). */
async function poseAnchor(page: Page) {
  return page.getByTestId('quiz-pippin').evaluate((root) => {
    const active = root.querySelector('[data-pippin-layer][data-active="true"] [data-pose-atlas]') as HTMLElement | null;
    const canvas = active?.querySelector('canvas.pose-atlas-canvas') as HTMLCanvasElement | null;
    if (!active || !canvas) throw new Error('no active pose canvas');
    const rect = canvas.getBoundingClientRect();
    const ax = Number(active.dataset.poseAnchorX) / Number(active.dataset.poseCanvasW);
    const ay = Number(active.dataset.poseAnchorY) / Number(active.dataset.poseCanvasH);
    return {
      x: rect.left + window.scrollX + rect.width * ax,
      y: rect.top + window.scrollY + rect.height * ay,
      pose: active.dataset.poseAtlas,
      width: rect.width,
      height: rect.height,
    };
  });
}

async function startLongTaskWatch(page: Page) {
  await page.evaluate(() => {
    const target = window as unknown as { __poseLongTasks?: PerformanceEntry[]; __poseLongObserver?: PerformanceObserver };
    target.__poseLongTasks = [];
    try {
      target.__poseLongObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) target.__poseLongTasks?.push(entry);
      });
      target.__poseLongObserver.observe({ entryTypes: ['longtask'] });
    } catch {
      target.__poseLongObserver = undefined;
    }
  });
}

async function stopLongTaskWatch(page: Page) {
  return page.evaluate(
    () =>
      new Promise<Array<{ name: string; startTime: number; duration: number }>>((resolve) => {
        const target = window as unknown as { __poseLongTasks?: PerformanceEntry[]; __poseLongObserver?: PerformanceObserver };
        window.requestAnimationFrame(() => {
          target.__poseLongObserver?.disconnect();
          resolve(
            (target.__poseLongTasks ?? []).map((entry) => ({
              name: entry.name,
              startTime: Math.round(entry.startTime),
              duration: Math.round(entry.duration),
            })),
          );
        });
      }),
  );
}

async function runPoseFlow(page: Page) {
  test.setTimeout(90_000);
  await setupQuizApp(page);
  await page.goto(`/app/quiz/${ZONE_ID}`);
  await expect(page.getByTestId('text-question-q-1')).toBeVisible();
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'idle');
  await waitForPoseCanvas(page, 'idle');
  await expectSingleVisiblePose(page, 'idle');
  const idleStart = await poseAnchor(page);
  expect(idleStart.pose).toBe('idle');
  expect(idleStart.width).toBeGreaterThan(20);
  expect(idleStart.height).toBeGreaterThan(20);

  // Let the authenticated shell's idle work settle before sampling: Vite dev
  // warms lazy route chunks and the quiz warms its AudioContext on idle.
  await page.waitForTimeout(4200);
  await startLongTaskWatch(page);
  // ---- idle -> lightbulb (checking) -> celebration -> idle ----------------
  const sheet = page.getByTestId('quiz-feedback-sheet');
  const checkButton = page.getByTestId('button-check-answer');
  await optionByText(page, QUESTIONS[0].correctText).click();
  await checkButton.click();
  await expect(sheet).toHaveAttribute('data-result', 'correct');
  await expectSingleVisiblePose(page, 'celebration');
  await waitForPoseCanvas(page, 'celebration');
  const celebrationAnchor = await poseAnchor(page);
  expect(celebrationAnchor.pose).toBe('celebration');
  expect(Math.abs(celebrationAnchor.x - idleStart.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(celebrationAnchor.y - idleStart.y)).toBeLessThanOrEqual(1);

  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-2')).toBeVisible();
  await expectSingleVisiblePose(page, 'idle');
  const idleBack = await poseAnchor(page);
  expect(Math.abs(idleBack.x - idleStart.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(idleBack.y - idleStart.y)).toBeLessThanOrEqual(1);

  // ---- wrong answer: reassure plays once, glows, then returns to rest -----
  await optionByText(page, QUESTIONS[1].wrongText).click();
  await checkButton.click();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expectSingleVisiblePose(page, 'reassure');
  await waitForPoseCanvas(page, 'reassure');
  const reassureAnchor = await poseAnchor(page);
  expect(reassureAnchor.pose).toBe('reassure');
  expect(Math.abs(reassureAnchor.x - idleStart.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(reassureAnchor.y - idleStart.y)).toBeLessThanOrEqual(1);

  const reassureRoot = page.locator('[data-pippin-layer="reassure"] [data-pose-atlas="reassure"]');
  const reassureCanvas = reassureRoot.locator('canvas.pose-atlas-canvas');
  const glow = reassureRoot.locator('[data-testid="pose-glow"]');
  await expect(reassureRoot).toHaveAttribute('data-pose-active', 'true');
  await expect(reassureRoot).toHaveAttribute('data-pose-done', 'false');
  await expect(glow).toHaveCount(1);
  await expect.poll(async () => Number(await glow.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 4000 }).toBeGreaterThan(0.85);

  // Starts near frame 0 when it becomes active and advances while playing.
  const startFrame = Number(await reassureCanvas.getAttribute('data-pose-frame'));
  expect(startFrame).toBeLessThanOrEqual(8);
  await page.waitForTimeout(450);
  const nextFrame = Number(await reassureCanvas.getAttribute('data-pose-frame'));
  expect(nextFrame).toBeGreaterThan(startFrame);
  expect(nextFrame).toBeLessThan(20);

  // The once clip finishes (30 frames x 100 ms), holds its last frame, then
  // QuizPippin springs back to idle while the wrong-answer sheet stays open.
  await expect(reassureRoot).toHaveAttribute('data-pose-done', 'true', { timeout: 6000 });
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-requested-pose', 'reassure');
  await expectSingleVisiblePose(page, 'idle');
  await expect(sheet).toBeVisible();
  await expect(reassureRoot).toHaveAttribute('data-pose-active', 'false');
  expect(Number(await reassureCanvas.getAttribute('data-pose-frame'))).toBe(29);
  await expect.poll(async () => Number(await glow.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 4000 }).toBeLessThan(0.05);

  // Layers stayed mounted (idle, lightbulb, celebration, reassure) with one visible.
  await expect(page.locator('[data-pippin-layer]')).toHaveCount(4);
  await expectSingleVisiblePose(page, 'idle');

  // ---- a later wrong answer restarts reassure from frame 0 ---------------
  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-3')).toBeVisible();
  await optionByText(page, QUESTIONS[2].wrongText).click();
  await checkButton.click();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expectSingleVisiblePose(page, 'reassure');
  await expect(reassureRoot).toHaveAttribute('data-pose-done', 'false');
  const restartFrame = Number(await reassureCanvas.getAttribute('data-pose-frame'));
  expect(restartFrame).toBeLessThanOrEqual(8);
  await page.waitForTimeout(350);
  expect(Number(await reassureCanvas.getAttribute('data-pose-frame'))).toBeGreaterThan(restartFrame);

  const longTasks = await stopLongTaskWatch(page);
  expect(longTasks, JSON.stringify(longTasks)).toEqual([]);
}

async function runLightbulbReactionFlow(page: Page) {
  test.setTimeout(60_000);
  await setupQuizApp(page, PROFILE, { checkDelayMs: 6000 });
  await page.goto(`/app/quiz/${ZONE_ID}`);
  await expect(page.getByTestId('text-question-q-1')).toBeVisible();
  await waitForPoseCanvas(page, 'idle');
  await expectSingleVisiblePose(page, 'idle');
  const idleStart = await poseAnchor(page);

  await optionByText(page, QUESTIONS[0].correctText).click();
  const checkButton = page.getByTestId('button-check-answer');
  await checkButton.click();
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'lightbulb', { timeout: 1500 });
  const lightbulbRoot = page.locator('[data-pippin-layer="lightbulb"] [data-pose-atlas="lightbulb"]');
  const lightbulbCanvas = lightbulbRoot.locator('canvas.pose-atlas-canvas');
  await expect(lightbulbCanvas).toHaveCount(1);
  await expect(lightbulbCanvas).toHaveCSS('opacity', '1', { timeout: 10_000 });
  await expectSingleVisiblePose(page, 'lightbulb');
  const lightbulbAnchor = await poseAnchor(page);
  expect(lightbulbAnchor.pose).toBe('lightbulb');
  expect(Math.abs(lightbulbAnchor.x - idleStart.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(lightbulbAnchor.y - idleStart.y)).toBeLessThanOrEqual(1);
  await expect(lightbulbRoot).toHaveAttribute('data-pose-active', 'true');
  await expect(lightbulbRoot).toHaveAttribute('data-pose-done', 'false');

  const startFrame = Number(await lightbulbCanvas.getAttribute('data-pose-frame'));
  expect(startFrame).toBeLessThanOrEqual(8);
  await page.waitForTimeout(450);
  const nextFrame = Number(await lightbulbCanvas.getAttribute('data-pose-frame'));
  expect(nextFrame).toBeGreaterThan(startFrame);

  // Once reaction reaches its final frame, holds it, calls onDone, and
  // QuizPippin returns to idle rest while the slow check is still pending.
  await expect(lightbulbRoot).toHaveAttribute('data-pose-done', 'true', { timeout: 6000 });
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'idle', { timeout: 1200 });
  await expect(lightbulbRoot).toHaveAttribute('data-pose-active', 'false');
  await expect(lightbulbCanvas).toHaveAttribute('data-pose-frame', '29');
  await expectSingleVisiblePose(page, 'idle');
  const idleRestAnchor = await poseAnchor(page);
  expect(idleRestAnchor.pose).toBe('idle');
  expect(Math.abs(idleRestAnchor.x - idleStart.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(idleRestAnchor.y - idleStart.y)).toBeLessThanOrEqual(1);

  // The lightbulb layer stays mounted (no remount) when the delayed check
  // resolves and celebration takes over.
  await page.evaluate(() => {
    const target = window as unknown as { __lightbulbLayer?: Element | null };
    target.__lightbulbLayer = document.querySelector('[data-pippin-layer="lightbulb"]');
  });
  await expect(page.getByTestId('quiz-feedback-sheet')).toHaveAttribute('data-result', 'correct', { timeout: 6000 });
  await expectSingleVisiblePose(page, 'celebration');
  const stillMounted = await page.evaluate(() => {
    const target = window as unknown as { __lightbulbLayer?: Element | null };
    return Boolean(
      target.__lightbulbLayer &&
        document.contains(target.__lightbulbLayer) &&
        target.__lightbulbLayer === document.querySelector('[data-pippin-layer="lightbulb"]'),
    );
  });
  expect(stillMounted).toBe(true);
}

async function runWelcomeBackAmbientFlow(
  page: Page,
  profile: typeof PROFILE,
  pose: 'welcome' | 'streak',
  options: { dueReviews?: ReviewDue[] } = {},
) {
  test.setTimeout(60_000);
  await setupQuizApp(page, profile, options);
  await expect(page.getByTestId('session-welcome')).toBeVisible();
  if (options.dueReviews?.length) {
    await expect(page.getByTestId('button-welcome-reviews')).toBeVisible();
  }
  if (pose === 'welcome') {
    // The welcome-back screen must never fall back to the explorer rig.
    await expect(page.locator('[data-testid="session-welcome"] canvas.explorer-canvas')).toHaveCount(0);
    await expect(page.locator('[data-testid="session-welcome"] [data-explorer]')).toHaveCount(0);
  }
  const selector = `[data-testid="session-welcome"] [data-pose-atlas="${pose}"] canvas.pose-atlas-canvas`;
  await waitForAmbientCanvas(page, selector);
  if (pose === 'streak') {
    // Pippin's feet must clear the third (flame) node badge in the route grid.
    const layout = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="session-welcome"]')!;
      const pippin = root.querySelector('[data-pose-atlas="streak"]')!.getBoundingClientRect();
      const badge = root.querySelectorAll('.mt-3.grid.grid-cols-3 > div > span')[2]!.getBoundingClientRect();
      return { pippinBottom: pippin.bottom, pippinWidth: pippin.width, badgeTop: badge.top };
    });
    expect(Math.round(layout.pippinWidth)).toBe(120);
    expect(layout.pippinBottom).toBeLessThan(layout.badgeTop);
  }
  const samples = await samplePoseCanvas(page, selector, 10_000);
  // expectLoopingSamples checks the frames sampled after 5s keep changing.
  expectLoopingSamples(samples, { expectBlend: pose === 'streak' });
}

async function runOnboardingAmbientFlow(page: Page) {
  test.setTimeout(90_000);
  await setupQuizApp(page, { ...PROFILE, onboarded: false });
  await expect(page.getByTestId('onboarding-card')).toBeVisible();
  await page.getByTestId('button-onboarding-continue').click();
  await expect(page.getByTestId('input-onboarding-name')).toBeVisible();
  const welcomeSelector = '[data-pose-step="name"] [data-pose-atlas="welcome"] canvas.pose-atlas-canvas';
  await waitForAmbientCanvas(page, welcomeSelector);
  const welcomeSamples = await samplePoseCanvas(page, welcomeSelector, 10_000);
  expectLoopingSamples(welcomeSamples);

  await page.getByTestId('input-onboarding-name').fill('Ada');
  await page.getByTestId('button-onboarding-continue').click();
  await expect(page.getByTestId('onboarding-goal-10')).toBeVisible();
  const studySelector = '[data-pose-step="goal"] [data-pose-atlas="study"] canvas.pose-atlas-canvas';
  await waitForAmbientCanvas(page, studySelector);
  const studySamples = await samplePoseCanvas(page, studySelector, 10_000);
  expectLoopingSamples(studySamples, { expectBlend: true });

  // The reminder step uses the streak atlas; the intro and name steps use welcome.
  await expect(page.locator('[data-pose-step="intro"] [data-pose-atlas="welcome"] canvas.pose-atlas-canvas')).toHaveCount(1);
  await page.getByTestId('onboarding-goal-10').click();
  await page.getByTestId('button-onboarding-continue').click();
  await expect(page.getByTestId('input-onboarding-reminder')).toBeVisible();
  const reminderSelector = '[data-pose-step="reminder"] [data-pose-atlas="streak"] canvas.pose-atlas-canvas';
  await waitForAmbientCanvas(page, reminderSelector);
  await expect(page.locator('[data-pose-step="reminder"] [data-pose-atlas="welcome"]')).toHaveCount(0);

  // Ready holds the celebration atlas; tapping Pippin replays it from frame 0.
  await page.getByTestId('button-onboarding-continue').click();
  const readySelector = '[data-pose-step="ready"] [data-pose-atlas="celebration"] canvas.pose-atlas-canvas';
  const readyCanvas = await waitForAmbientCanvas(page, readySelector);
  await expect.poll(async () => Number(await readyCanvas.getAttribute('data-pose-frame')), { timeout: 3000 }).toBeGreaterThan(5);
  await page.getByTestId('button-replay-onboarding-pippin').click();
  await expect.poll(async () => Number(await readyCanvas.getAttribute('data-pose-frame')), { timeout: 1500 }).toBeLessThan(3);
  await expect(page.locator('[data-pose-step="ready"] [data-pose-atlas="celebration"]')).toHaveAttribute('data-pose-done', 'false');
}

async function runNotFoundAmbientFlow(page: Page) {
  test.setTimeout(60_000);
  await page.goto('/off-the-map-pose-check');
  const selector = '[data-pose-atlas="tired"] canvas.pose-atlas-canvas';
  await waitForAmbientCanvas(page, selector);
  const samples = await samplePoseCanvas(page, selector, 10_000);
  expectLoopingSamples(samples, { expectBlend: true });
}

test.describe('pose atlases at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('quiz poses keep one visible sprite, 0 long tasks, anchor within 1px, and reassure returns to rest', async ({ page }) => {
    await runPoseFlow(page);
  });

  test('lightbulb thinking reaction plays once, holds last frame and returns to idle rest without remounting', async ({ page }) => {
    await runLightbulbReactionFlow(page);
  });

  test('welcome-back with streak 0 and reviews due shows the welcome pose animating after 5s and no explorer canvas at 390x844', async ({ page }) => {
    await runWelcomeBackAmbientFlow(
      page,
      { ...PROFILE, currentStreak: 0, longestStreak: 0 },
      'welcome',
      { dueReviews: [REVIEW_DUE] },
    );
  });

  test('welcome-back streak keeps animating for 10 seconds at 390x844', async ({ page }) => {
    await runWelcomeBackAmbientFlow(page, { ...PROFILE, currentStreak: 5, longestStreak: 7 }, 'streak');
  });

  test('onboarding welcome and study poses keep animating for 10 seconds at 390x844', async ({ page }) => {
    await runOnboardingAmbientFlow(page);
  });

  test('404 tired pose keeps animating for 10 seconds at 390x844', async ({ page }) => {
    await runNotFoundAmbientFlow(page);
  });

  test('reduced motion shows the poster still instead of a pose canvas', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setupQuizApp(page);
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    const poster = page.locator('img[data-pose-poster="idle"]');
    await expect(poster).toBeVisible();
    await expect(poster).toHaveAttribute('src', '/pippin/poses/idle-poster.webp');
    await expect(page.locator('canvas.pose-atlas-canvas')).toHaveCount(0);
  });
});

test.describe('pose atlases on desktop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('quiz poses keep one visible sprite, 0 long tasks, anchor within 1px, and reassure returns to rest', async ({ page }) => {
    await runPoseFlow(page);
  });

  test('lightbulb thinking reaction plays once, holds last frame and returns to idle rest without remounting', async ({ page }) => {
    await runLightbulbReactionFlow(page);
  });

  test('welcome-back welcome pose keeps animating for 10 seconds on desktop', async ({ page }) => {
    await runWelcomeBackAmbientFlow(
      page,
      { ...PROFILE, currentStreak: 0, longestStreak: 0 },
      'welcome',
      { dueReviews: [REVIEW_DUE] },
    );
  });

  test('welcome-back streak keeps animating for 10 seconds on desktop', async ({ page }) => {
    await runWelcomeBackAmbientFlow(page, { ...PROFILE, currentStreak: 5, longestStreak: 7 }, 'streak');
  });

  test('onboarding welcome and study poses keep animating for 10 seconds on desktop', async ({ page }) => {
    await runOnboardingAmbientFlow(page);
  });

  test('404 tired pose keeps animating for 10 seconds on desktop', async ({ page }) => {
    await runNotFoundAmbientFlow(page);
  });
});
