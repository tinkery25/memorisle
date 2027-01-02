import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Instant quiz feedback acceptance at 390x844:
 * select -> Check -> Checking -> green/red bottom sheet -> Continue ->
 * combo, XP count-up, result screen; plus one network-failure path.
 *
 * Videos are recorded for every run (`video: 'on'`); set
 * RECORD_ACCEPTANCE_DIR=reference/acceptance/quiz-feedback to also save the
 * right/wrong/error/count-up screenshots used as acceptance evidence.
 */

test.use({
  viewport: { width: 390, height: 844 },
  video: { mode: 'on', size: { width: 390, height: 844 } },
});

const ACCEPTANCE_DIR = process.env.RECORD_ACCEPTANCE_DIR;

async function capture(page: Page, name: string) {
  if (!ACCEPTANCE_DIR) return;
  mkdirSync(ACCEPTANCE_DIR, { recursive: true });
  // Let the current spring settle so acceptance screenshots show the resting UI.
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(ACCEPTANCE_DIR, `${name}.png`) });
}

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
};

type CheckCall = { questionIndex: number; selectedOption: string };
type SubmissionPayload = {
  quizId: string;
  zoneId: string;
  answers: Array<{ questionIndex: number; selectedOption: string }>;
  timeSpentSeconds: number;
};
type MockState = {
  checkCalls: CheckCall[];
  failChecks: number;
  submission: SubmissionPayload | null;
  submissionCalls: number;
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
};

function fulfillJson(route: Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') {
    return route.fulfill({ status: 204, headers: CORS_HEADERS });
  }
  return route.fulfill({
    status,
    headers: CORS_HEADERS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

function optionByText(page: Page, text: string) {
  return page.locator('[data-testid^="button-option-"]').filter({ hasText: text });
}

/** Mocks Supabase auth + the quiz endpoints, then signs in via the email code flow. */
async function setupQuizApp(page: Page): Promise<MockState> {
  const state: MockState = { checkCalls: [], failChecks: 0, submission: null, submissionCalls: 0 };

  await page.addInitScript(() => {
    const target = window as unknown as { __haptics?: Array<number | number[]> };
    target.__haptics = [];
    Object.defineProperty(Navigator.prototype, 'vibrate', {
      configurable: true,
      value: function vibrate(pattern: number | number[]) {
        target.__haptics?.push(pattern);
        return true;
      },
    });
  });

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
      energy: PROFILE.energy,
      energyMax: 5,
      gems: PROFILE.gems,
      freeScoreThresholdPct: 70,
      firstAttemptEnergyCost: 1,
      zeroEnergyXpMultiplier: 0.5,
      zeroEnergyQuizGems: 0,
      mode: 'first_attempt',
      showOutOfEnergy: false,
      showCostBriefing: true,
      nextRefillAt: null,
      refill: {
        cost: 40,
        usedToday: false,
        canAfford: PROFILE.gems >= 40,
        missingGems: Math.max(0, 40 - PROFILE.gems),
        available: false,
      },
    });
  });

  await page.route('**/rest/v1/rpc/check_quiz_answer**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    const body = route.request().postDataJSON() as {
      p_quiz_id: string;
      p_question_index: number;
      p_selected: string;
    };
    state.checkCalls.push({ questionIndex: body.p_question_index, selectedOption: body.p_selected });
    if (state.failChecks > 0) {
      state.failChecks -= 1;
      return fulfillJson(route, 503, { message: 'Network unavailable' });
    }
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
    if (fn === 'quiz-attempts') {
      state.submissionCalls += 1;
      const payload = route.request().postDataJSON() as SubmissionPayload;
      state.submission = payload;
      const review = QUESTIONS.map((question, index) => ({
        questionIndex: index,
        correctText: question.correctText,
        explanation: question.explanation,
        isCorrect: payload.answers[index]?.selectedOption === question.correctText,
      }));
      const score = review.filter((item) => item.isCorrect).length;
      const perfect = score === QUESTIONS.length;
      const xpEarned = score * 10 + (perfect ? 25 : 0);
      const gemsEarned = perfect ? 5 : 1;
      const energyOutcome = score * 10 >= 70 ? 'free_pass' : 'charged';
      return fulfillJson(route, 201, {
        attemptId: 'attempt-e2e',
        score,
        totalQuestions: 10,
        percentage: score * 10,
        xpEarned,
        gemsEarned,
        energyUsed: energyOutcome === 'charged' ? 1 : 0,
        energyOutcome,
        isReview: false,
        leveledUp: false,
        streakExtended: false,
        freezeUsed: false,
        streakUpdated: false,
        nextZoneUnlocked: false,
        reviewScheduled: true,
        zoneStatus: score >= 8 ? 'mastered' : 'in_progress',
        review,
        profile: {
          ...PROFILE,
          xp: PROFILE.xp + xpEarned,
          gems: PROFILE.gems + gemsEarned,
          energy: PROFILE.energy - (energyOutcome === 'charged' ? 1 : 0),
        },
      });
    }
    return fulfillJson(route, 200, {});
  });

  await page.goto('/login');
  await page.getByTestId('input-login-email').fill('learner@example.com');
  await page.getByTestId('button-continue-email').click();
  await expect(page.getByTestId('input-login-code')).toBeVisible();
  await page.getByTestId('input-login-code').fill('123456');
  await expect(page).toHaveURL(/\/app$/);
  return state;
}

test('quiz answer feedback: right then wrong, combo, XP count-up and result at 390x844', async ({ page }) => {
  test.setTimeout(90_000);
  const state = await setupQuizApp(page);
  await page.goto(`/app/quiz/${ZONE_ID}`);
  await expect(page.getByTestId('text-question-q-1')).toBeVisible();
  await expect(page.getByTestId('text-quiz-progress')).toHaveText('0%');
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'idle');

  const checkButton = page.getByTestId('button-check-answer');
  const sheet = page.getByTestId('quiz-feedback-sheet');
  await expect(checkButton).toBeDisabled();

  // ---- Question 1: RIGHT ---------------------------------------------------
  await optionByText(page, QUESTIONS[0].correctText).click();
  await expect(optionByText(page, QUESTIONS[0].correctText)).toHaveAttribute('data-state', 'selected');
  await expect(checkButton).toBeEnabled();
  await checkButton.click();
  // Optimistic Checking state shows immediately and is replaced by the sheet.
  await expect(checkButton).toHaveAttribute('data-phase', 'working');
  await expect(checkButton).toContainText(/Checking/i);
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-result', 'correct');
  await expect(sheet.getByTestId('text-feedback-title')).toHaveText('Correct!');
  await expect(sheet.getByTestId('text-feedback-correct-answer')).toHaveText(QUESTIONS[0].correctText);
  await expect(sheet.getByTestId('text-feedback-explanation')).toHaveText(QUESTIONS[0].explanation);
  await expect(sheet.locator('.bg-emerald-700').first()).toBeVisible();
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'celebration');
  await expect(page.getByTestId('text-quiz-progress')).toHaveText('10%');
  await expect(optionByText(page, QUESTIONS[0].correctText)).toHaveAttribute('data-state', 'correct');
  await expect(page.getByTestId('button-quiz-sound')).toHaveAttribute('aria-pressed', 'false');
  await capture(page, '01-right-feedback');
  // Remember the celebration layer's DOM node to prove Pippin never remounts.
  await page.evaluate(() => {
    const target = window as unknown as { __celebrationLayer?: Element | null };
    target.__celebrationLayer = document.querySelector('[data-pippin-layer="celebration"]');
  });
  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-2')).toBeVisible();

  // ---- Question 2: WRONG ---------------------------------------------------
  await optionByText(page, QUESTIONS[1].wrongText).click();
  await checkButton.click();
  await expect(checkButton).toContainText(/Checking/i);
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expect(sheet.getByTestId('text-feedback-title')).toHaveText('Not quite');
  await expect(sheet.getByTestId('text-feedback-correct-answer')).toHaveText(QUESTIONS[1].correctText);
  await expect(sheet.getByTestId('text-feedback-explanation')).toHaveText(QUESTIONS[1].explanation);
  await expect(sheet.locator('.bg-red-700').first()).toBeVisible();
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'reassure');
  await expect(optionByText(page, QUESTIONS[1].wrongText)).toHaveAttribute('data-state', 'wrong');
  await expect(optionByText(page, QUESTIONS[1].correctText)).toHaveAttribute('data-state', 'correct');
  await expect(page.locator('[data-testid^="button-option-"][data-state="muted"]')).toHaveCount(2);
  await expect(page.getByTestId('quiz-combo')).toHaveCount(0);
  await capture(page, '02-wrong-feedback');
  if (ACCEPTANCE_DIR) {
    // Peak of the warm reassure glow (fade-in finishes at ~450ms; clip runs 3s).
    const glow = page.locator('[data-pippin-layer="reassure"] [data-testid="pose-glow"]');
    await expect
      .poll(async () => Number(await glow.evaluate((el) => getComputedStyle(el).opacity)), { timeout: 4000 })
      .toBeGreaterThan(0.98);
    await page.screenshot({ path: join(ACCEPTANCE_DIR, '08-wrong-feedback-glow-peak-390x844.png') });
  }

  // Pippin's layers stay mounted across pose changes (no remount/re-fetch).
  const pippinStillMounted = await page.evaluate(() => {
    const target = window as unknown as { __celebrationLayer?: Element | null };
    return Boolean(
      target.__celebrationLayer &&
      document.contains(target.__celebrationLayer) &&
      target.__celebrationLayer === document.querySelector('[data-pippin-layer="celebration"]'),
    );
  });
  expect(pippinStillMounted).toBe(true);
  await expect(page.locator('[data-pippin-layer]')).toHaveCount(4);

  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-3')).toBeVisible();

  // ---- Questions 3-10: all RIGHT so the run ends 9/10 (90%) ----------------
  for (let index = 2; index < QUESTIONS.length; index += 1) {
    await expect(page.getByTestId(`text-question-q-${index + 1}`)).toBeVisible();
    await optionByText(page, QUESTIONS[index].correctText).click();
    await checkButton.click();
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('data-result', 'correct');
    await expect(sheet.getByTestId('text-feedback-title')).toHaveText('Correct!');
    if (index === 3) {
      // Q3 + Q4 correct after the Q2 miss -> two in a row.
      await expect(page.getByTestId('quiz-combo')).toContainText('2 in a row');
      await capture(page, '03-combo-and-right-feedback');
    }
    if (index === 4) {
      await expect(page.getByTestId('quiz-combo')).toContainText('3 in a row');
    }
    if (index === 9) {
      await expect(page.getByTestId('quiz-combo')).toContainText('8 in a row');
      await capture(page, '04-combo-eight');
    }
    await page.getByTestId('button-feedback-continue').click();
    if (index < QUESTIONS.length - 1) {
      await expect(sheet).toBeHidden();
    }
  }

  // ---- End-of-quiz XP count-up, then the existing result screen ------------
  const countup = page.getByTestId('quiz-xp-countup');
  await expect(countup).toBeVisible();
  await expect(page.getByTestId('quiz-pippin')).toHaveAttribute('data-pose', 'celebration');
  const earlyXp = await page.getByTestId('text-xp-countup').textContent();
  expect(earlyXp).toMatch(/^\+\d+ XP$/);
  await expect(page.getByTestId('text-xp-countup')).toHaveText('+90 XP', { timeout: 5000 });
  await expect(countup).toHaveAttribute('data-complete', 'true');
  await capture(page, '05-xp-countup');

  await expect(page.getByTestId('text-result-percentage')).toHaveText('90%', { timeout: 6000 });
  await expect(page.getByTestId('quiz-review')).toBeVisible();
  await expect(page.getByTestId('quiz-review').locator('li')).toHaveCount(10);
  await expect(page.getByTestId('quiz-review')).toContainText('Correct: ' + QUESTIONS[1].correctText);
  await capture(page, '06-result-screen');

  // ---- Requests: one right and one wrong answer were checked and recorded --
  expect(state.checkCalls).toHaveLength(10);
  state.checkCalls.forEach((call, index) => {
    expect(call.questionIndex).toBe(index);
    const expected = index === 1 ? QUESTIONS[index].wrongText : QUESTIONS[index].correctText;
    expect(call.selectedOption).toBe(expected);
  });
  expect(state.submissionCalls).toBe(1);
  expect(state.submission?.quizId).toBe(QUIZ_ID);
  expect(state.submission?.zoneId).toBe(ZONE_ID);
  expect(state.submission?.answers).toHaveLength(10);
  state.submission?.answers.forEach((answer, index) => {
    expect(answer.questionIndex).toBe(index);
    const expected = index === 1 ? QUESTIONS[index].wrongText : QUESTIONS[index].correctText;
    expect(answer.selectedOption).toBe(expected);
  });

  // ---- Haptics: short pulse on right, double on wrong ----------------------
  const haptics = await page.evaluate(
    () => (window as unknown as { __haptics?: Array<number | number[]> }).__haptics ?? [],
  );
  expect(haptics).toHaveLength(10);
  expect(haptics[0]).toBe(32);
  expect(haptics[1]).toEqual([36, 56, 36]);
  expect(haptics.slice(2).every((pattern) => pattern === 32)).toBe(true);
});

test('quiz check retries once on a network failure, then keeps the selection on a clear error', async ({ page }) => {
  test.setTimeout(60_000);
  const state = await setupQuizApp(page);
  await page.goto(`/app/quiz/${ZONE_ID}`);
  await expect(page.getByTestId('text-question-q-1')).toBeVisible();

  // Sound is optional and behind a mute setting that persists locally.
  const soundButton = page.getByTestId('button-quiz-sound');
  await soundButton.click();
  await expect(soundButton).toHaveAttribute('aria-pressed', 'true');
  await expect(soundButton).toHaveAttribute('data-muted', 'true');
  expect(await page.evaluate(() => localStorage.getItem('memorisle:quiz-sound-muted'))).toBe('1');
  await soundButton.click();
  await expect(soundButton).toHaveAttribute('aria-pressed', 'false');

  const checkButton = page.getByTestId('button-check-answer');
  const sheet = page.getByTestId('quiz-feedback-sheet');
  const errorAlert = page.getByTestId('text-quiz-check-error');

  // ---- One failed request is retried once and succeeds silently ------------
  state.failChecks = 1;
  const firstOption = optionByText(page, QUESTIONS[0].correctText);
  await firstOption.click();
  await checkButton.click();
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-result', 'correct');
  expect(state.checkCalls.filter((call) => call.questionIndex === 0)).toHaveLength(2);
  expect(state.checkCalls.filter((call) => call.questionIndex === 0).every((call) => call.selectedOption === QUESTIONS[0].correctText)).toBe(true);
  await expect(errorAlert).toHaveCount(0);

  await page.getByTestId('button-feedback-continue').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('text-question-q-2')).toBeVisible();

  // ---- Two failures show a clear error, keep the selection, and allow retry -
  state.failChecks = 2;
  const secondOption = optionByText(page, QUESTIONS[1].wrongText);
  await secondOption.click();
  await checkButton.click();
  await expect(errorAlert).toBeVisible();
  await expect(errorAlert).toContainText(/could not check that answer/i);
  await expect(sheet).toHaveCount(0);
  // Exactly one automatic retry was made for this question.
  expect(state.checkCalls.filter((call) => call.questionIndex === 1)).toHaveLength(2);
  expect(state.checkCalls.filter((call) => call.questionIndex === 1).every((call) => call.selectedOption === QUESTIONS[1].wrongText)).toBe(true);
  // The selection is not lost: it stays highlighted, options stay locked and
  // the Check button is ready to try again.
  await expect(secondOption).toHaveAttribute('data-state', 'selected');
  await expect(secondOption).toHaveAttribute('data-selected', 'true');
  await expect(secondOption).toBeDisabled();
  await expect(checkButton).toBeEnabled();
  await expect(checkButton).toHaveAttribute('data-phase', 'idle');
  await expect(page.getByTestId('text-quiz-progress')).toHaveText('10%');
  await capture(page, '07-check-error-keeps-selection');

  // Manual retry now succeeds (server is back) and records the same selection.
  await checkButton.click();
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-result', 'wrong');
  await expect(sheet.getByTestId('text-feedback-correct-answer')).toHaveText(QUESTIONS[1].correctText);
  expect(state.checkCalls.filter((call) => call.questionIndex === 1)).toHaveLength(3);
  expect(state.checkCalls.filter((call) => call.questionIndex === 1).every((call) => call.selectedOption === QUESTIONS[1].wrongText)).toBe(true);
});
