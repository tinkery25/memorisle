import { expect, test, type Page } from '@playwright/test';

// Long-task sampling shouldn't compete with Playwright's failure-only video encoder.
test.use({ video: 'off' });

/**
 * Pose-atlas acceptance (batch 1) at 390x844 and desktop:
 * - exactly one pose visible at a time after each swap,
 * - 0 long tasks while switching idle -> celebration -> idle and playing encourage,
 * - body anchor moves at most 1 px across idle -> celebration -> idle,
 * - quiz wrong answer: encourage plays with code glow, finishes, returns to idle.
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

function fulfillJson(route: import('@playwright/test').Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
  return route.fulfill({ status, headers: CORS_HEADERS, contentType: 'application/json', body: JSON.stringify(body) });
}

function optionByText(page: Page, text: string) {
  return page.locator('[data-testid^="button-option-"]').filter({ hasText: text });
}

async function setupQuizApp(page: Page) {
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
  await page.route('**/rest/v1/rpc/check_quiz_answer**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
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
    if (fn === 'profile') return fulfillJson(route, 200, PROFILE);
    if (fn === 'dashboard') return fulfillJson(route, 200, DASHBOARD);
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
  // ---- idle -> celebration -> idle (body anchor must stay put) -------------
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

  // ---- wrong answer: encourage plays once, glows, then returns to rest ----
  await optionByText(page, QUESTIONS[1].wrongText).click();
  await checkButton.click();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expectSingleVisiblePose(page, 'encourage');
  await waitForPoseCanvas(page, 'encourage');

  const encourageRoot = page.locator('[data-pippin-layer="encourage"] [data-pose-atlas="encourage"]');
  const encourageCanvas = encourageRoot.locator('canvas.pose-atlas-canvas');
  const glow = encourageRoot.locator('[data-testid="pose-glow"]');
  await expect(encourageRoot).toHaveAttribute('data-pose-active', 'true');
  await expect(encourageRoot).toHaveAttribute('data-pose-done', 'false');
  await expect(glow).toHaveCount(1);
  await expect.poll(async () => Number(await glow.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 4000 }).toBeGreaterThan(0.85);

  // Starts near frame 0 when it becomes active and advances while playing.
  const startFrame = Number(await encourageCanvas.getAttribute('data-pose-frame'));
  expect(startFrame).toBeLessThanOrEqual(8);
  await page.waitForTimeout(450);
  const nextFrame = Number(await encourageCanvas.getAttribute('data-pose-frame'));
  expect(nextFrame).toBeGreaterThan(startFrame);
  expect(nextFrame).toBeLessThan(20);

  // The once clip finishes (30 frames x 100 ms), holds its last frame, then
  // QuizPippin springs back to idle while the wrong-answer sheet stays open.
  await expect(encourageRoot).toHaveAttribute('data-pose-done', 'true', { timeout: 6000 });
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-requested-pose', 'encourage');
  await expectSingleVisiblePose(page, 'idle');
  await expect(sheet).toBeVisible();
  await expect(encourageRoot).toHaveAttribute('data-pose-active', 'false');
  expect(Number(await encourageCanvas.getAttribute('data-pose-frame'))).toBe(29);
  await expect.poll(async () => Number(await glow.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 4000 }).toBeLessThan(0.05);

  // Layers stayed mounted (idle, celebration, encourage) with one visible.
  await expect(page.locator('[data-pippin-layer]')).toHaveCount(3);
  await expectSingleVisiblePose(page, 'idle');

  // ---- a later wrong answer restarts encourage from frame 0 ---------------
  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-3')).toBeVisible();
  await optionByText(page, QUESTIONS[2].wrongText).click();
  await checkButton.click();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expectSingleVisiblePose(page, 'encourage');
  await expect(encourageRoot).toHaveAttribute('data-pose-done', 'false');
  const restartFrame = Number(await encourageCanvas.getAttribute('data-pose-frame'));
  expect(restartFrame).toBeLessThanOrEqual(8);
  await page.waitForTimeout(350);
  expect(Number(await encourageCanvas.getAttribute('data-pose-frame'))).toBeGreaterThan(restartFrame);

  const longTasks = await stopLongTaskWatch(page);
    expect(longTasks, JSON.stringify(longTasks)).toEqual([]);
}
test.describe('pose atlases at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('quiz poses keep one visible sprite, 0 long tasks, anchor within 1px, and encourage returns to rest', async ({ page }) => {
    await runPoseFlow(page);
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
  test('quiz poses keep one visible sprite, 0 long tasks, anchor within 1px, and encourage returns to rest', async ({ page }) => {
    await runPoseFlow(page);
  });
});
