import type { ReviewDue } from './types';

export type IslandReviewGroup = {
  islandId: string;
  islandTitle: string;
  reviews: ReviewDue[];
};

/**
 * Due reviews are ordered oldest-first by the server, so keeping insertion
 * order makes the island with the most overdue review appear first.
 */
export function groupReviewsByIsland(reviews: ReviewDue[]): IslandReviewGroup[] {
  const groups = new Map<string, IslandReviewGroup>();
  for (const review of reviews) {
    const group = groups.get(review.islandId);
    if (group) {
      group.reviews.push(review);
    } else {
      groups.set(review.islandId, {
        islandId: review.islandId,
        islandTitle: review.islandTitle,
        reviews: [review],
      });
    }
  }
  return [...groups.values()];
}

/** "Due today", "Waiting 3 days" — relative to the learner's local date. */
export function waitingLabel(date: string, now = new Date()) {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return 'Review waiting';
  const due = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((today - due) / 86_400_000));
  if (days === 0) return 'Due today';
  if (days === 1) return 'Waiting 1 day';
  return `Waiting ${days} days`;
}

/** Pluralised review count used in headings and buttons. */
export function reviewCountLabel(count: number) {
  return `${count} ${count === 1 ? 'review' : 'reviews'}`;
}
