import { ArrowRight, CalendarClock, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { groupReviewsByIsland, waitingLabel } from '@/lib/reviews';
import type { ReviewDue } from '@/lib/types';

/**
 * Due reviews grouped by island. The list arrives ordered by the oldest due
 * date, so the island with the most overdue review comes first.
 */
export function ReviewList({ reviews, limit }: { reviews: ReviewDue[]; limit?: number }) {
  const visible = typeof limit === 'number' ? reviews.slice(0, limit) : reviews;
  const groups = groupReviewsByIsland(visible);

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.islandId}>
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <p className="truncate font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
              {group.islandTitle}
            </p>
            <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] text-accent">
              {group.reviews.length} due
            </span>
          </div>
          <div className="paper-slip overflow-hidden">
            {group.reviews.map((review) => (
              <Link
                key={review.zoneId}
                to={`/app/quiz/${review.zoneId}`}
                data-testid={`link-review-${review.zoneId}`}
                className="group flex items-center gap-3 border-t border-border/70 px-4 py-3.5 transition-colors first:border-t-0 hover:bg-secondary/15"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-primary/20 bg-secondary/35 text-primary">
                  <RotateCcw className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{review.zoneTitle}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                    <CalendarClock className="size-3 shrink-0" />
                    {waitingLabel(review.nextReviewDate)}
                    <span aria-hidden>·</span>
                    <span>{Math.round(review.masteryScore)}% familiar</span>
                  </p>
                </div>
                <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
