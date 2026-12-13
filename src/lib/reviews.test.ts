import assert from 'node:assert/strict';
import test from 'node:test';
import { groupReviewsByIsland, reviewCountLabel, waitingLabel } from './reviews.ts';
import type { ReviewDue } from './types.ts';

const review = (overrides: Partial<ReviewDue>): ReviewDue => ({
  zoneId: 'zone-1',
  islandId: 'island-1',
  islandTitle: 'Cell Biology',
  zoneTitle: 'Membranes',
  nextReviewDate: '2026-12-13',
  masteryScore: 80,
  ...overrides,
});

test('groupReviewsByIsland keeps islands together in first-seen order', () => {
  const groups = groupReviewsByIsland([
    review({ zoneId: 'a', islandId: 'island-2', islandTitle: 'Genetics' }),
    review({ zoneId: 'b', islandId: 'island-1' }),
    review({ zoneId: 'c', islandId: 'island-2', islandTitle: 'Genetics' }),
  ]);

  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map((group) => group.islandTitle), ['Genetics', 'Cell Biology']);
  assert.deepEqual(groups[0].reviews.map((item) => item.zoneId), ['a', 'c']);
  assert.deepEqual(groups[1].reviews.map((item) => item.zoneId), ['b']);
});

test('groupReviewsByIsland returns an empty list when nothing is due', () => {
  assert.deepEqual(groupReviewsByIsland([]), []);
});

test('waitingLabel describes today, yesterday and older reviews', () => {
  const now = new Date(2026, 11, 13);

  assert.equal(waitingLabel('2026-12-13', now), 'Due today');
  assert.equal(waitingLabel('2026-12-12', now), 'Waiting 1 day');
  assert.equal(waitingLabel('2026-12-08', now), 'Waiting 5 days');
  // A future date should not show negative days.
  assert.equal(waitingLabel('2026-12-20', now), 'Due today');
});

test('waitingLabel tolerates a malformed date', () => {
  assert.equal(waitingLabel('not-a-date'), 'Review waiting');
});

test('reviewCountLabel pluralises one review', () => {
  assert.equal(reviewCountLabel(0), '0 reviews');
  assert.equal(reviewCountLabel(1), '1 review');
  assert.equal(reviewCountLabel(9), '9 reviews');
});
