import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Compass, Flame, RotateCcw, Snowflake } from 'lucide-react';
import type { UserProfile } from '@/lib/types';
import { BrandMark } from '@/components/brand';
import { RedPanda } from '@/components/red-panda';
import { firstNameFor, greetingFor } from '@/lib/names';

/**
 * A short, once-per-session welcome that primes the next study loop instead of
 * dropping the learner straight onto a dashboard. It stays until the learner
 * chooses "Open my map", so the first screen is never a flash they missed.
 */
export function SessionWelcome({
  profile,
  reviewsDue,
  questsReady,
  onReviews,
  onDone,
}: {
  profile: UserProfile;
  reviewsDue: number;
  questsReady: number;
  onReviews: () => void;
  onDone: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const firstName = firstNameFor(profile.displayName) || 'explorer';
  const day = new Date().toLocaleDateString(undefined, { weekday: 'long' });

  const nodes = [
    { label: 'One quiz', icon: Compass, tone: 'primary' as const },
    { label: reviewsDue === 1 ? 'One review' : `${reviewsDue} reviews`, icon: RotateCcw, tone: 'secondary' as const },
    { label: profile.currentStreak > 1 ? `${profile.currentStreak}-day flame` : 'Keep the flame', icon: Flame, tone: 'accent' as const },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Welcome back, ${firstName}`}
      data-testid="session-welcome"
      className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-background"
    >
      <div className="flex min-h-full flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-10">
      <div className="flex shrink-0 items-center justify-between">
        <BrandMark size="xs" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Today · {day}</span>
      </div>

      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-10">
        <motion.p
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mb-3 field-label text-accent"
        >
          {greetingFor()}
        </motion.p>
        <motion.h1
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.06 }}
          className="font-display text-5xl leading-[.95] tracking-[-0.045em] sm:text-6xl"
        >
          Welcome back,<br />
          <em className="text-primary">{firstName}.</em>
        </motion.h1>

        <p className="mt-5 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
          {reviewsDue > 0
            ? `Your map is ready. ${reviewsDue === 1 ? 'One review is' : `${reviewsDue} reviews are`} waiting, and the flame is still lit.`
            : 'Your map is ready. A short session today keeps the whole archipelago moving.'}
        </p>

        <div className="relative mt-8">
          <svg viewBox="0 0 320 96" fill="none" aria-hidden className="h-auto w-full text-border">
            <motion.path
              d="M10 78C52 16 92 96 150 58S254 18 310 66"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeDasharray="3 6"
              strokeLinecap="round"
              initial={reducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1, delay: 0.15, ease: 'easeInOut' }}
            />
            {[
              { x: 10, y: 78 },
              { x: 150, y: 58 },
              { x: 310, y: 66 },
            ].map((point, index) => (
              <motion.circle
                key={`${point.x}-${point.y}`}
                cx={point.x}
                cy={point.y}
                r={7}
                className="text-background"
                fill="currentColor"
                stroke={index === 1 ? 'hsl(var(--primary))' : 'hsl(var(--primary))'}
                strokeWidth="2"
                initial={reducedMotion ? false : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.25, delay: 0.55 + index * 0.22 }}
              />
            ))}
          </svg>
          {/* Pippin waits at the end of the route: on fire with a live
              streak, exploring when reviews are due, holding the banner
              otherwise. */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 1.05, ease: 'easeOut' }}
            className="pointer-events-none absolute bottom-[46px] right-0 w-[92px]"
            aria-hidden
          >
            <RedPanda
              pose={profile.currentStreak > 1 ? 'streak' : reviewsDue > 0 ? 'explorer' : 'encourage'}
              className="w-full drop-shadow-[0_8px_12px_rgba(34,47,42,.16)]"
            />
          </motion.div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {nodes.map(({ label, icon: Icon, tone }, index) => (
              <motion.div
                key={label}
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.62 + index * 0.2 }}
                className="flex flex-col items-center gap-1.5 text-center"
              >
                <span className={`grid size-8 place-items-center rounded-full ${tone === 'secondary' ? 'bg-secondary/55 text-secondary-foreground' : tone === 'accent' ? 'bg-accent/20 text-accent-foreground' : 'bg-primary/10 text-primary'}`}>
                  <Icon className="size-3.5" strokeWidth={2} />
                </span>
                <span className="text-[10px] font-medium leading-tight text-muted-foreground">{label}</span>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="mt-8 flex items-center gap-3 rounded-2xl border border-border/70 bg-card/70 px-4 py-3">
          <Flame className="size-4 shrink-0 text-accent" />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {profile.streakFreezesAvailable > 0
              ? `${profile.streakFreezesAvailable} streak freeze${profile.streakFreezesAvailable === 1 ? '' : 's'} in reserve.`
              : 'No freeze left — one quiz today protects your streak.'}
          </p>
          <Snowflake className="ml-auto size-4 shrink-0 text-secondary-foreground" />
        </div>
      </div>

      <div className="mx-auto w-full max-w-[440px] shrink-0">
        {questsReady > 0 && (
          <p className="mb-3 text-center text-[11px] text-muted-foreground">
            {questsReady} quest reward{questsReady === 1 ? '' : 's'} ready to collect.
          </p>
        )}
        <button
          type="button"
          onClick={onDone}
          data-testid="button-welcome-continue"
          className="flex w-full items-center justify-between gap-3 rounded-full bg-primary px-6 py-4 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.99]"
        >
          <span>Open my map</span>
          <ArrowRight className="size-4" />
        </button>
        {reviewsDue > 0 && (
          <button
            type="button"
            onClick={onReviews}
            data-testid="button-welcome-reviews"
            className="mt-3 flex w-full items-center justify-between gap-3 rounded-full border border-border bg-card px-6 py-4 text-sm font-semibold text-foreground transition-colors hover:border-primary/45"
          >
            <span className="inline-flex items-center gap-2">
              <RotateCcw className="size-4 text-primary" />
              Clear {reviewsDue === 1 ? 'your review' : `${reviewsDue} reviews`}
            </span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </button>
        )}
        <p className="mt-4 text-center font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
          {reviewsDue > 0 ? 'Reviews never use energy' : 'Your route is ready when you are'}
        </p>
      </div>
      </div>
    </div>
  );
}
