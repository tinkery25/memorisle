import { ArrowLeft, RotateCcw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell, PageFrame, Topline } from '@/components/memorisle-shell';
import { ReviewList } from '@/components/review-list';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { useGetDueReviews } from '@/hooks/use-memorisle';
import { reviewCountLabel } from '@/lib/reviews';

export default function ReviewsPage() {
  const reviews = useGetDueReviews();

  if (reviews.isLoading) return <AppShell><PageFrame><LoadingState label="Gathering the reviews that are waiting." /></PageFrame></AppShell>;
  if (reviews.isError) return <AppShell><PageFrame><ErrorState detail={errorMessage(reviews.error)} onRetry={() => reviews.refetch()} /></PageFrame></AppShell>;

  const due = reviews.data ?? [];
  const countLabel = reviewCountLabel(due.length);

  return (
    <AppShell>
      <PageFrame className="max-w-[980px]">
        <Link to="/app" data-testid="button-reviews-back" className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <ArrowLeft className="size-4" /> Today
        </Link>

        <div className="mt-8">
          <Topline
            eyebrow={due.length ? `${countLabel} waiting` : 'Review queue'}
            title={<>Keep what you<br /><em className="text-primary">already know.</em></>}
          >
            <div className="hidden rounded-full border border-border bg-card px-4 py-2 text-right sm:block">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Cost</p>
              <p className="mt-0.5 text-xs font-semibold text-foreground">No energy</p>
            </div>
          </Topline>
          <p className="-mt-4 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
            A review is the same zone, revisited. Your answers are scored the same way, the schedule moves forward, and your streak stays warm.
          </p>
        </div>

        <div className="mt-8 mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border/80 py-3 font-mono text-[9px] uppercase tracking-[0.13em] text-muted-foreground">
          <span data-testid="text-review-count" className="inline-flex items-center gap-1.5 text-foreground">
            <RotateCcw className="size-3 text-primary" /> {countLabel} due
          </span>
          <span>Free to review</span>
          <span>Grouped by island</span>
        </div>

        {due.length === 0 ? (
          <div className="paper-slip px-6 py-14 text-center" data-testid="text-reviews-empty">
            <Sparkles className="mx-auto mb-4 size-6 text-secondary-foreground" />
            <p className="font-display text-4xl leading-none tracking-[-0.03em]">Clear water ahead.</p>
            <p className="mx-auto mt-3 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
              No reviews are waiting. A zone returns to this queue when its next interval comes around.
            </p>
            <Link to="/app" className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
              Back to your map
            </Link>
          </div>
        ) : (
          <ReviewList reviews={due} />
        )}
      </PageFrame>
    </AppShell>
  );
}
