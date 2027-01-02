export const ENERGY_MAX = 5;
export const ENERGY_REFILL_COST = 40;
export const ENERGY_REFILL_INTERVAL_HOURS = 6;
export const ENERGY_FIRST_ATTEMPT_COST = 1;
export const ENERGY_FREE_PASS_THRESHOLD_PCT = 70;
export const ZERO_ENERGY_XP_MULTIPLIER = 0.5;
export const ZERO_ENERGY_QUIZ_GEMS = 0;

export const QUIZ_QUESTION_COUNT = 10;
export const QUIZ_XP_PER_CORRECT = 10;
export const QUIZ_PERFECT_XP_BONUS = 25;
export const QUIZ_GEMS_BASE = 1;
export const QUIZ_GEMS_PERFECT = 5;

export type EnergyOutcomeValue = 'charged' | 'free_pass' | 'zero_energy_practice' | 'review';

export type EnergyRefillState =
  | { state: 'full' }
  | { state: 'used-today' }
  | { state: 'insufficient'; missing: number; cost: number }
  | { state: 'available'; cost: number };

/**
 * The single place that decides whether the gem refill button can do anything.
 * The server re-checks all four cases inside `refill_energy_with_gems`, so this
 * only drives the copy and the disabled state.
 */
export function energyRefillState(input: {
  energy: number;
  gems: number;
  usedToday: boolean;
  cost?: number;
}): EnergyRefillState {
  const cost = input.cost ?? ENERGY_REFILL_COST;
  if (input.energy >= ENERGY_MAX) return { state: 'full' };
  if (input.usedToday) return { state: 'used-today' };
  if (input.gems < cost) return { state: 'insufficient', missing: cost - input.gems, cost };
  return { state: 'available', cost };
}

/** Full first-attempt XP before any zero-energy reduction. */
export function fullQuizXp(score: number, total = QUIZ_QUESTION_COUNT): number {
  const safeScore = Math.max(0, Math.floor(score));
  return safeScore * QUIZ_XP_PER_CORRECT + (safeScore === total ? QUIZ_PERFECT_XP_BONUS : 0);
}

/** Full first-attempt quiz gems before any zero-energy suppression. */
export function fullQuizGems(score: number, total = QUIZ_QUESTION_COUNT): number {
  return Math.floor(score) === total ? QUIZ_GEMS_PERFECT : QUIZ_GEMS_BASE;
}

/** Below-threshold first attempts at 0 energy earn floor(full XP * 0.5). */
export function zeroEnergyXp(fullXp: number, multiplier = ZERO_ENERGY_XP_MULTIPLIER): number {
  return Math.floor(Math.max(0, fullXp) * multiplier);
}

/** Exact pre-quiz briefing copy for a first attempt with energy available. */
export function freePassBriefingCopy(thresholdPct = ENERGY_FREE_PASS_THRESHOLD_PCT): string {
  return `Score ${thresholdPct}% or higher and this costs nothing.`;
}

/** Zero-energy preview copy: a high score is a full free pass, below is practice. */
export function zeroEnergyBriefingCopy(
  thresholdPct = ENERGY_FREE_PASS_THRESHOLD_PCT,
  multiplier = ZERO_ENERGY_XP_MULTIPLIER,
): string {
  return `Score ${thresholdPct}% or higher earns full rewards. Below ${thresholdPct}% is practice: ${Math.round(multiplier * 100)}% XP and no quiz gems.`;
}

/** Falls back gracefully when an older server/mock omits energyOutcome. */
export function resolveEnergyOutcome(
  input: { energyOutcome?: EnergyOutcomeValue; isReview: boolean; energyUsed: number; percentage: number },
  thresholdPct = ENERGY_FREE_PASS_THRESHOLD_PCT,
): EnergyOutcomeValue {
  if (input.energyOutcome) return input.energyOutcome;
  if (input.isReview) return 'review';
  if (input.energyUsed > 0) return 'charged';
  return input.percentage >= thresholdPct ? 'free_pass' : 'zero_energy_practice';
}

/** Result-screen energy note derived only from the server outcome. */
export function energyOutcomeNote(
  outcome: EnergyOutcomeValue,
  thresholdPct = ENERGY_FREE_PASS_THRESHOLD_PCT,
  multiplier = ZERO_ENERGY_XP_MULTIPLIER,
): string {
  switch (outcome) {
    case 'charged':
      return `1 energy used · score below ${thresholdPct}%`;
    case 'free_pass':
      return `0 energy used · score ${thresholdPct}% or higher`;
    case 'zero_energy_practice':
      return `Zero-energy practice · 0 energy · ${Math.round(multiplier * 100)}% XP · no quiz gems`;
    case 'review':
      return 'Review · 0 energy';
  }
}
