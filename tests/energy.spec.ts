import { expect, test, type Page, type Route } from '@playwright/test';

// One explicit mobile viewport keeps this energy spec fast and deterministic.
test.use({ video: 'off', viewport: { width: 390, height: 844 } });
test.skip(({ isMobile }) => Boolean(isMobile), 'this spec sets its own 390x844 viewport');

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
const BASE_PROFILE = {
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

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
};

function fulfillJson(route: Route, status: number, body: unknown) {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
  return route.fulfill({ status, headers: CORS_HEADERS, contentType: 'application/json', body: JSON.stringify(body) });
}

function optionByText(page: Page, text: string) {
  return page.locator('[data-testid^="button-option-"]').filter({ hasText: text });
}

type EnergyState = {
  energy: number;
  gems: number;
  usedToday: boolean;
  review: boolean;
  attemptDone: boolean;
  recordCalls: number;
  quizGenerateCalls: number;
  refillCalls: number;
  submissionCalls: number;
};

async function setupEnergyApp(
  page: Page,
  options: { energy?: number; gems?: number; usedToday?: boolean; review?: boolean } = {},
): Promise<EnergyState> {
  const state: EnergyState = {
    energy: options.energy ?? 5,
    gems: options.gems ?? 0,
    usedToday: Boolean(options.usedToday),
    review: Boolean(options.review),
    attemptDone: Boolean(options.review),
    recordCalls: 0,
    quizGenerateCalls: 0,
    refillCalls: 0,
    submissionCalls: 0,
  };

  const currentProfile = () => ({
    ...BASE_PROFILE,
    energy: state.energy,
    gems: state.gems,
    energyRefillUsedToday: state.usedToday,
  });

  const dashboard = () => ({
    profile: currentProfile(),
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
  });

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
    const isFirstAttempt = !state.review && !state.attemptDone;
    const canAfford = state.gems >= 40;
    return fulfillJson(route, 200, {
      zoneId: body.p_zone_id ?? ZONE_ID,
      isFirstAttempt,
      energy: state.energy,
      energyMax: 5,
      gems: state.gems,
      freeScoreThresholdPct: 70,
      firstAttemptEnergyCost: 1,
      zeroEnergyXpMultiplier: 0.5,
      zeroEnergyQuizGems: 0,
      mode: isFirstAttempt ? 'first_attempt' : 'review',
      showOutOfEnergy: isFirstAttempt && state.energy < 1,
      showCostBriefing: isFirstAttempt && state.energy >= 1,
      nextRefillAt: state.energy < 5 ? new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString() : null,
      refill: {
        cost: 40,
        usedToday: state.usedToday,
        canAfford,
        missingGems: Math.max(0, 40 - state.gems),
        available: state.energy < 5 && !state.usedToday && canAfford,
      },
    });
  });

  await page.route('**/rest/v1/rpc/record_practice_start**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS_HEADERS });
    state.recordCalls += 1;
    const eligible = !state.review && !state.attemptDone && state.energy < 1;
    return fulfillJson(route, 200, eligible
      ? { recorded: true, eventId: 1 }
      : { recorded: false, reason: 'not_eligible' });
  });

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
    if (fn === 'profile') return fulfillJson(route, 200, currentProfile());
    if (fn === 'dashboard') return fulfillJson(route, 200, dashboard());
    if (fn === 'zone-detail') return fulfillJson(route, 200, ZONE);
    if (fn === 'island-detail') return fulfillJson(route, 200, ISLAND);
    if (fn === 'zone-quiz') {
      state.quizGenerateCalls += 1;
      return fulfillJson(route, 200, QUIZ);
    }
    if (fn === 'energy-refill') {
      const body = route.request().postDataJSON() as { method?: string } | null;
      if (body?.method === 'gems') {
        state.refillCalls += 1;
        if (state.usedToday) return fulfillJson(route, 409, { error: 'You have already refilled energy today' });
        if (state.gems < 40) return fulfillJson(route, 409, { error: 'Not enough gems' });
        state.gems -= 40;
        state.energy = 5;
        state.usedToday = true;
        return fulfillJson(route, 200, {
          energy: 5,
          energyLastRefill: NOW,
          gems: state.gems,
          cost: 40,
          energyRefillUsedToday: true,
          nextRefillAt: null,
        });
      }
      return fulfillJson(route, 200, { energy: state.energy, energyLastRefill: NOW, gems: state.gems, nextRefillAt: null });
    }
    if (fn === 'quiz-attempts') {
      state.submissionCalls += 1;
      const payload = route.request().postDataJSON() as {
        answers: Array<{ questionIndex: number; selectedOption: string }>;
      };
      const review = QUESTIONS.map((question, index) => ({
        questionIndex: index,
        correctText: question.correctText,
        explanation: question.explanation,
        isCorrect: payload.answers[index]?.selectedOption === question.correctText,
      }));
      const score = review.filter((item) => item.isCorrect).length;
      const perfect = score === QUESTIONS.length;
      const fullXp = score * 10 + (perfect ? 25 : 0);
      const fullGems = perfect ? 5 : 1;
      const firstAttempt = !state.review && !state.attemptDone;
      let energyOutcome: 'charged' | 'free_pass' | 'zero_energy_practice' | 'review';
      let xpEarned = 0;
      let gemsEarned = 0;
      let energyUsed = 0;
      if (!firstAttempt) {
        energyOutcome = 'review';
      } else if (score * 10 >= 70) {
        energyOutcome = 'free_pass';
        xpEarned = fullXp;
        gemsEarned = fullGems;
      } else if (state.energy >= 1) {
        energyOutcome = 'charged';
        xpEarned = fullXp;
        gemsEarned = fullGems;
        energyUsed = 1;
        state.energy -= 1;
      } else {
        energyOutcome = 'zero_energy_practice';
        xpEarned = Math.floor(fullXp * 0.5);
        gemsEarned = 0;
      }
      state.attemptDone = true;
      state.gems += gemsEarned;
      return fulfillJson(route, 201, {
        attemptId: 'attempt-e2e',
        score,
        totalQuestions: 10,
        percentage: score * 10,
        xpEarned,
        gemsEarned,
        energyUsed,
        energyOutcome,
        isReview: !firstAttempt,
        leveledUp: false,
        streakExtended: false,
        freezeUsed: false,
        streakUpdated: false,
        nextZoneUnlocked: false,
        reviewScheduled: true,
        zoneStatus: score * 10 >= 80 ? 'mastered' : 'in_progress',
        review,
        profile: { ...currentProfile(), xp: BASE_PROFILE.xp + xpEarned },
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

async function completeQuiz(page: Page, correctCount: number) {
  for (let index = 0; index < QUESTIONS.length; index += 1) {
    await expect(page.getByTestId(`text-question-q-${index + 1}`)).toBeVisible();
    const isCorrect = index < correctCount;
    const text = isCorrect ? QUESTIONS[index].correctText : QUESTIONS[index].wrongText;
    await optionByText(page, text).click();
    await page.getByTestId('button-check-answer').click();
    const sheet = page.getByTestId('quiz-feedback-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('data-result', isCorrect ? 'correct' : 'wrong');
    await page.getByTestId('button-feedback-continue').click();
    if (index < QUESTIONS.length - 1) {
      await expect(sheet).toBeHidden();
    }
  }
  await expect(page.getByTestId('text-result-percentage')).toBeVisible({ timeout: 8000 });
}

test.describe('energy limits rewards, never learning', () => {
  test('out-of-energy screen: copy, action order, Start quiz and below-70% practice result', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 0, gems: 0 });
    await page.goto(`/app/quiz/${ZONE_ID}`);

    const screen = page.getByTestId('out-of-energy-screen');
    await expect(screen).toBeVisible();
    await expect(screen).toContainText("You're out of energy.");
    await expect(screen).toContainText('Counts toward your map. Score 70% or higher earns full rewards.');
    await expect(screen).toContainText('Below 70% becomes practice: 50% XP and no quiz gems. Reviews and repeat practice stay free.');
    await expect(screen.locator('[data-pose-atlas="tired"] canvas.pose-atlas-canvas')).toHaveCount(1);
    expect((await screen.locator('button').allTextContents()).map((text) => text.trim())).toEqual([
      'Start quiz',
      'Refill 40 gems',
      'Not now',
    ]);
    expect(state.quizGenerateCalls).toBe(0);
    expect(state.recordCalls).toBe(0);

    await page.getByTestId('button-start-quiz').click();
    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    await expect(page.getByTestId('quiz-cost-briefing')).toContainText(
      'Score 70% or higher earns full rewards. Below 70% is practice: 50% XP and no quiz gems.',
    );
    expect(state.recordCalls).toBe(1);
    expect(state.quizGenerateCalls).toBe(1);

    await completeQuiz(page, 6);
    await expect(page.getByTestId('text-result-percentage')).toHaveText('60%');
    await expect(page.getByTestId('text-result-xp')).toHaveText('+30 XP');
    await expect(page.getByTestId('text-result-gems')).toHaveText('+0');
    await expect(page.getByTestId('text-energy-outcome')).toHaveText(
      'Zero-energy practice · 0 energy · 50% XP · no quiz gems',
    );
    await expect(page.getByText('Zero-energy practice · 50% XP · no quiz gems')).toBeVisible();
  });

  test('zero-energy first attempt at 70%+ is a full free pass with full XP and gems', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 0, gems: 0 });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('out-of-energy-screen')).toBeVisible();
    await page.getByTestId('button-start-quiz').click();
    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    expect(state.recordCalls).toBe(1);

    await completeQuiz(page, 8);
    await expect(page.getByTestId('text-result-percentage')).toHaveText('80%');
    await expect(page.getByTestId('text-result-xp')).toHaveText('+80 XP');
    await expect(page.getByTestId('text-result-gems')).toHaveText('+1');
    await expect(page.getByTestId('text-energy-outcome')).toHaveText('0 energy used · score 70% or higher');
    await expect(page.getByText(/Zero-energy practice/)).toHaveCount(0);
    expect(state.energy).toBe(0);
  });

  test('first attempt with energy shows the free-pass briefing and charges 1 energy below 70%', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 2, gems: 0 });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('out-of-energy-screen')).toHaveCount(0);
    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    await expect(page.getByTestId('quiz-cost-briefing')).toContainText(
      'Score 70% or higher and this costs nothing.',
    );
    expect(state.recordCalls).toBe(0);

    await completeQuiz(page, 6);
    await expect(page.getByTestId('text-result-percentage')).toHaveText('60%');
    await expect(page.getByTestId('text-result-xp')).toHaveText('+60 XP');
    await expect(page.getByTestId('text-result-gems')).toHaveText('+1');
    await expect(page.getByTestId('text-energy-outcome')).toHaveText('1 energy used · score below 70%');
    expect(state.energy).toBe(1);
  });

  test('a review at zero energy skips the zero-energy screen and earns no rewards', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 0, gems: 0, review: true });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('out-of-energy-screen')).toHaveCount(0);
    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    await expect(page.getByTestId('quiz-cost-briefing')).toContainText('Review · 0 energy · 0 XP / 0 quiz gems');
    expect(state.recordCalls).toBe(0);

    await completeQuiz(page, 8);
    await expect(page.getByTestId('text-result-percentage')).toHaveText('80%');
    await expect(page.getByTestId('text-result-xp')).toHaveText('+0 XP');
    await expect(page.getByTestId('text-result-gems')).toHaveText('+0');
    await expect(page.getByTestId('text-energy-outcome')).toHaveText('Review · 0 energy');
  });

  test('Refill 40 gems unlocks the normal first-attempt quiz without recording a zero-energy practice start', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 0, gems: 50 });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    const refill = page.getByTestId('button-refill-energy-gems');
    await expect(refill).toBeEnabled();
    await expect(refill).toHaveText('Refill 40 gems');
    await refill.click();

    await expect(page.getByTestId('text-question-q-1')).toBeVisible();
    await expect(page.getByTestId('quiz-cost-briefing')).toContainText(
      'Score 70% or higher and this costs nothing.',
    );
    await expect(page.getByTestId('out-of-energy-screen')).toHaveCount(0);
    expect(state.refillCalls).toBe(1);
    expect(state.energy).toBe(5);
    expect(state.gems).toBe(10);
    expect(state.recordCalls).toBe(0);
  });

  test('Not now returns to the island without generating a quiz; insufficient gems explain the disabled refill', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await setupEnergyApp(page, { energy: 0, gems: 10 });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('out-of-energy-screen')).toBeVisible();
    await expect(page.getByTestId('button-refill-energy-gems')).toBeDisabled();
    await expect(page.getByTestId('out-of-energy-screen')).toContainText('Need 30 more gems');
    await expect(page.getByTestId('button-start-quiz')).toBeEnabled();

    await page.getByTestId('button-not-now').click();
    await expect(page).toHaveURL(new RegExp(`/app/islands/${ISLAND_ID}$`));
    expect(state.quizGenerateCalls).toBe(0);
    expect(state.refillCalls).toBe(0);
    expect(state.recordCalls).toBe(0);
  });

  test('a used daily gem refill disables Refill 40 gems with its reason', async ({ page }) => {
    test.setTimeout(60_000);
    await setupEnergyApp(page, { energy: 0, gems: 50, usedToday: true });
    await page.goto(`/app/quiz/${ZONE_ID}`);
    await expect(page.getByTestId('out-of-energy-screen')).toBeVisible();
    await expect(page.getByTestId('button-refill-energy-gems')).toBeDisabled();
    await expect(page.getByTestId('out-of-energy-screen')).toContainText('Refilled today · back tomorrow');
  });
});
