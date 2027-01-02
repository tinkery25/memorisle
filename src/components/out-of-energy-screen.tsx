import { ArrowRight, Gem, Play } from 'lucide-react';
import { RedPanda } from '@/components/red-panda';
import { ENERGY_FREE_PASS_THRESHOLD_PCT, ZERO_ENERGY_XP_MULTIPLIER } from '@/lib/energy';
import type { QuizAccess } from '@/lib/types';

/**
 * Zero-energy gate before a first attempt. Learning is never blocked:
 * "Start quiz" begins a normal first attempt whose rewards are decided at
 * submit (score >= 70% = full free pass, below = practice). Refill with gems is
 * optional; "Not now" returns to the island without starting or paying.
 */
export function OutOfEnergyScreen({
  zoneTitle,
  access,
  refillPending,
  refillError,
  onStartQuiz,
  onRefill,
  onNotNow,
}: {
  zoneTitle?: string;
  access: QuizAccess;
  refillPending: boolean;
  refillError: string;
  onStartQuiz: () => void;
  onRefill: () => void;
  onNotNow: () => void;
}) {
  const threshold = access.freeScoreThresholdPct ?? ENERGY_FREE_PASS_THRESHOLD_PCT;
  const multiplierPct = Math.round((access.zeroEnergyXpMultiplier ?? ZERO_ENERGY_XP_MULTIPLIER) * 100);
  const refill = access.refill;
  const refillLabel = refillPending ? 'Refilling energy' : `Refill ${refill.cost} gems`;
  const refillReason = refill.usedToday
    ? 'Refilled today · back tomorrow'
    : !refill.canAfford
      ? `Need ${refill.missingGems} more gem${refill.missingGems === 1 ? '' : 's'}`
      : '';

  return (
    <div
      data-testid="out-of-energy-screen"
      className="mx-auto max-w-[560px] rounded-[24px] border border-border bg-card px-6 py-8 text-center shadow-[0_1px_0_rgba(34,47,42,0.06)] sm:px-10 sm:py-10"
    >
      <RedPanda pose="tired" className="mx-auto h-[176px] w-auto" />
      <p className="mt-5 field-label text-accent">Energy is resting</p>
      <h1 className="mt-3 font-display text-4xl leading-[.96] tracking-[-0.04em] sm:text-5xl">
        You're out of energy.
      </h1>
      {zoneTitle && (
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{zoneTitle}</p>
      )}
      <p className="mx-auto mt-5 max-w-[40ch] text-sm font-semibold leading-relaxed text-foreground">
        Counts toward your map. Score {threshold}% or higher earns full rewards.
      </p>
      <p className="mx-auto mt-2 max-w-[42ch] text-sm leading-relaxed text-muted-foreground">
        Below {threshold}% becomes practice: {multiplierPct}% XP and no quiz gems. Reviews and repeat practice stay free.
      </p>

      <div className="mt-8 flex flex-col items-stretch gap-3">
        <button
          type="button"
          onClick={onStartQuiz}
          data-testid="button-start-quiz"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.99]"
        >
          <Play className="size-4" aria-hidden /> Start quiz
        </button>

        <button
          type="button"
          onClick={onRefill}
          disabled={!refill.available || refillPending}
          data-testid="button-refill-energy-gems"
          aria-describedby={refillReason ? 'refill-reason' : undefined}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-6 py-3.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/45 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Gem className="size-4 text-accent" aria-hidden /> {refillLabel}
        </button>
        {refillReason && (
          <p id="refill-reason" className="-mt-1 text-xs text-muted-foreground">{refillReason}</p>
        )}
        {refillError && (
          <p role="alert" className="break-words text-xs text-destructive">{refillError}</p>
        )}

        <button
          type="button"
          onClick={onNotNow}
          data-testid="button-not-now"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          Not now <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
