import { motion } from 'framer-motion';
import { ArrowRight, CalendarClock, Flame, Sparkles, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useUpdateProfile } from '@/hooks/use-memorisle';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import { errorMessage } from '@/components/states';
import { cleanDisplayName, initialsFor } from '@/lib/names';

const GOALS = [5, 10, 20, 30];

export function DailyGoalOnboarding({
  initialGoal,
  initialReminder,
  initialName,
  emailFallback = '',
  onComplete,
}: {
  initialGoal: number;
  initialReminder: string;
  initialName?: string | null;
  emailFallback?: string;
  onComplete?: () => void;
}) {
  const updateProfile = useUpdateProfile();
  const [goal, setGoal] = useState(initialGoal || 20);
  const [reminder, setReminder] = useState(initialReminder || '19:00');
  const [name, setName] = useState(initialName ?? '');
  const [error, setError] = useState('');
  const forge = useForgePhase(900);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const initials = initialsFor(cleanDisplayName(name) || emailFallback);

  const save = (skip = false) => {
    setError('');
    if (!skip && !cleanDisplayName(name)) {
      setError('Tell us what to call you — a first name is enough.');
      return;
    }
    const fallbackName = cleanDisplayName(name) || cleanDisplayName(emailFallback.replace(/@.*$/, ''));
    forge.begin();
    updateProfile.mutate({
      data: {
        ...(fallbackName ? { displayName: fallbackName } : {}),
        ...(skip ? {} : { dailyGoalMinutes: goal, reminderTime: reminder }),
        timezone,
        onboarded: true,
      },
    }, {
      onSuccess: () => {
        forge.succeed();
        // A first-run learner just met the app; don't follow onboarding with a
        // "welcome back" intro. Later sessions still get it.
        onComplete?.();
      },
      onError: (cause) => {
        forge.fail();
        setError(errorMessage(cause) || 'Could not save your study rhythm.');
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-foreground/35 p-4 backdrop-blur-sm">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        data-testid="onboarding-card"
        className="w-full max-w-lg rounded-[14px] border border-border/80 bg-card p-6 shadow-xl sm:p-8"
      >
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-secondary/45 text-primary"><Sparkles className="size-5" /></span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Set your rhythm</p>
            <h2 id="onboarding-title" className="font-display text-3xl leading-none tracking-[-0.03em]">A small daily loop.</h2>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
          Pick a goal you can keep. Memorisle will shape the day around it — one quiz, three gentle quests, and a streak that survives real life.
        </p>

        <label htmlFor="onboarding-name" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <UserRound className="size-3.5" /> What should we call you?
        </label>
        <div className="mb-2 flex items-center gap-3">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            {initials || <UserRound className="size-4" />}
          </span>
          <input
            id="onboarding-name"
            type="text"
            value={name}
            onChange={(event) => { setName(event.target.value); setError(''); }}
            maxLength={40}
            autoComplete="given-name"
            placeholder="e.g. Ada"
            data-testid="input-onboarding-name"
            className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
          />
        </div>
        <p className="mb-6 text-[11px] text-muted-foreground">This becomes your avatar initials. You can change it later.</p>

        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Minutes a day</p>
        <div className="mb-6 grid grid-cols-4 gap-2">
          {GOALS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              onClick={() => setGoal(minutes)}
              aria-pressed={goal === minutes}
              data-testid={`onboarding-goal-${minutes}`}
              className={`rounded-2xl border px-2 py-3 text-sm font-semibold transition-colors ${goal === minutes ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:border-primary/50'}`}
            >
              {minutes}
              <span className="mt-0.5 block text-[10px] font-normal opacity-70">min</span>
            </button>
          ))}
        </div>

        <label htmlFor="onboarding-reminder" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          <CalendarClock className="size-3.5" /> Daily reminder
        </label>
        <input
          id="onboarding-reminder"
          type="time"
          value={reminder}
          onChange={(event) => setReminder(event.target.value)}
          data-testid="input-onboarding-reminder"
          className="mb-2 w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
        />
        <p className="mb-6 text-[11px] text-muted-foreground">Times use your device timezone ({timezone}).</p>

        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-secondary/30 p-4">
          <Flame className="mt-0.5 size-4 shrink-0 text-accent" />
          <p className="text-xs leading-relaxed text-foreground/70">
            Miss one day and a streak freeze covers it automatically. You can buy more with gems later.
          </p>
        </div>

        {error && <p role="alert" className="mb-4 break-words text-xs text-destructive">{error}</p>}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => save(true)}
            disabled={updateProfile.isPending}
            data-testid="button-onboarding-skip"
            data-busy={forge.phase === 'working'}
            className="btn-forge text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            Skip for now
          </button>
          <ForgeActionButton
            type="button"
            phase={forge.phase}
            onClick={() => save(false)}
            testId="button-onboarding-save"
            tone="primary"
            fullWidth={false}
            workingLabel="Saving your rhythm"
            doneLabel="Rhythm set"
            idle={
              <>
                Start my daily loop
                <ArrowRight className="size-4" />
              </>
            }
          />
        </div>
      </motion.div>
    </div>
  );
}
