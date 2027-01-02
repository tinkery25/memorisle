import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ENERGY_FREE_PASS_THRESHOLD_PCT,
  ENERGY_REFILL_COST,
  ZERO_ENERGY_XP_MULTIPLIER,
  energyOutcomeNote,
  energyRefillState,
  freePassBriefingCopy,
  fullQuizGems,
  fullQuizXp,
  resolveEnergyOutcome,
  zeroEnergyBriefingCopy,
  zeroEnergyXp,
} from './energy.ts';

test('a full energy bar offers no refill', () => {
  assert.deepEqual(
    energyRefillState({ energy: 5, gems: 500, usedToday: false }),
    { state: 'full' },
  );
});

test('a used daily refill stays closed even with spare gems', () => {
  assert.deepEqual(
    energyRefillState({ energy: 2, gems: 500, usedToday: true }),
    { state: 'used-today' },
  );
});

test('insufficient gems report how many are missing', () => {
  assert.deepEqual(
    energyRefillState({ energy: 1, gems: 15, usedToday: false }),
    { state: 'insufficient', missing: ENERGY_REFILL_COST - 15, cost: ENERGY_REFILL_COST },
  );
});

test('exactly the refill cost is enough', () => {
  assert.deepEqual(
    energyRefillState({ energy: 4, gems: ENERGY_REFILL_COST, usedToday: false }),
    { state: 'available', cost: ENERGY_REFILL_COST },
  );
});

test('the cost can come from the server profile', () => {
  assert.deepEqual(
    energyRefillState({ energy: 0, gems: 60, usedToday: false, cost: 50 }),
    { state: 'available', cost: 50 },
  );
});

test('full first-attempt rewards match the SQL formula, including the perfect bonus', () => {
  assert.equal(fullQuizXp(0), 0);
  assert.equal(fullQuizXp(7), 70);
  assert.equal(fullQuizXp(8), 80);
  assert.equal(fullQuizXp(10), 125);
  assert.equal(fullQuizGems(0), 1);
  assert.equal(fullQuizGems(9), 1);
  assert.equal(fullQuizGems(10), 5);
});

test('zero-energy practice XP floors full XP at 50%; free passes keep full XP', () => {
  assert.equal(ZERO_ENERGY_XP_MULTIPLIER, 0.5);
  assert.equal(zeroEnergyXp(fullQuizXp(6)), 30);
  assert.equal(zeroEnergyXp(fullQuizXp(7)), 35);
  assert.equal(zeroEnergyXp(fullQuizXp(10)), 62);
  // 70%+ is a free pass with full rewards even at zero energy.
  assert.equal(fullQuizXp(8), 80);
  assert.equal(fullQuizGems(10), 5);
});

test('energy outcome notes distinguish charged, free pass, practice and review', () => {
  assert.equal(energyOutcomeNote('charged'), '1 energy used · score below 70%');
  assert.equal(energyOutcomeNote('free_pass'), '0 energy used · score 70% or higher');
  assert.equal(
    energyOutcomeNote('zero_energy_practice'),
    'Zero-energy practice · 0 energy · 50% XP · no quiz gems',
  );
  assert.equal(energyOutcomeNote('review'), 'Review · 0 energy');
});

test('energy outcome fallback and briefing copy use the shared threshold constant', () => {
  assert.equal(ENERGY_FREE_PASS_THRESHOLD_PCT, 70);
  assert.equal(freePassBriefingCopy(), 'Score 70% or higher and this costs nothing.');
  assert.match(zeroEnergyBriefingCopy(), /Score 70% or higher earns full rewards/);
  assert.match(zeroEnergyBriefingCopy(), /50% XP and no quiz gems/);
  assert.equal(resolveEnergyOutcome({ isReview: true, energyUsed: 0, percentage: 100 }), 'review');
  assert.equal(resolveEnergyOutcome({ isReview: false, energyUsed: 1, percentage: 40 }), 'charged');
  assert.equal(resolveEnergyOutcome({ isReview: false, energyUsed: 0, percentage: 70 }), 'free_pass');
  assert.equal(resolveEnergyOutcome({ isReview: false, energyUsed: 0, percentage: 60 }), 'zero_energy_practice');
  assert.equal(
    resolveEnergyOutcome({ energyOutcome: 'free_pass', isReview: false, energyUsed: 0, percentage: 90 }),
    'free_pass',
  );
});
