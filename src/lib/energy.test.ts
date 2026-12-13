import assert from 'node:assert/strict';
import test from 'node:test';
import { ENERGY_REFILL_COST, energyRefillState } from './energy.ts';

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
