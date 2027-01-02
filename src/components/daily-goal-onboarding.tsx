import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CalendarClock, Sparkles, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useUpdateProfile } from '@/hooks/use-memorisle';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import { RedPanda, type RedPandaPose } from '@/components/red-panda';
import { errorMessage } from '@/components/states';
import { cleanDisplayName, initialsFor } from '@/lib/names';
import { SPRINGS } from '@/lib/motion';

const GOALS = [
  { minutes: 5, caption: 'A gentle warm-up' },
  { minutes: 10, caption: 'A solid session' },
  { minutes: 20, caption: 'My sweet spot' },
  { minutes: 30, caption: 'Deep explorer' },
];

const REMINDER_CHIPS = [
  { label: 'Morning · 08:00', value: '08:00' },
  { label: 'Lunchtime · 13:00', value: '13:00' },
  { label: 'Evening · 19:00', value: '19:00' },
  { label: 'Night owl · 21:30', value: '21:30' },
];

type Step = 'intro' | 'name' | 'goal' | 'reminder' | 'ready';

const STEP_ORDER: Step[] = ['intro', 'name', 'goal', 'reminder', 'ready'];

/** The four questions carry the counter, like the reference flow (01/04…). */
const STEP_COUNT: Partial<Record<Step, number>> = {
  name: 1,
  goal: 2,
  reminder: 3,
  ready: 4,
};

const STEP_POSE: Record<Step, RedPandaPose> = {
  intro: 'welcome',
  name: 'welcome',
  goal: 'study',
  // The 156px desktop slot runs the streak loop (atlas authored for ~133px;
  // checked visually at 156px and the feet still clear the controls).
  reminder: 'streak',
  ready: 'celebration',
};

/**
 * First-run onboarding as a short chat with Pippin: he asks your name, how
 * long you can study each day and when to remind you, plays back the plan,
 * then hands you to the dashboard. Full-screen sheet on phones, centred
 * card on larger screens; every answer saves through the same profile
 * update as the old form.
 */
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
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState<Step>('intro');
  const [goal, setGoal] = useState(initialGoal || 20);
  const [reminder, setReminder] = useState(initialReminder || '19:00');
  const [name, setName] = useState(initialName ?? '');
  const [error, setError] = useState('');
  const [replaySignal, setReplaySignal] = useState(0);
  const forge = useForgePhase(900);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const initials = initialsFor(cleanDisplayName(name) || emailFallback);
  const displayName = cleanDisplayName(name) || 'explorer';
  const saving = forge.phase !== 'idle';

  const bubbleText = (current: Step): string => {
    switch (current) {
      case 'intro':
        return "Hi there! I'm Pippin. Four quick questions and I'll draw your first island around you.";
      case 'name':
        return 'First things first — what do you want me to call you?';
      case 'goal':
        return 'How much time can you give your map each day? Honest answers only — tiny loops win.';
      case 'reminder':
        return 'Lovely. And what time shall I remind you? Pick a pocket of calm in your day.';
      case 'ready':
        return `Lovely, ${displayName} — ${goal} minutes a day, and I'll nudge you at ${reminder}. Miss a day and a streak freeze covers you. Shall we draw your first island?`;
    }
  };

  // Typewriter speech, the way the reference mascot chats. Progress is kept
  // per step: going Back to a step already seen shows its text immediately
  // (or resumes mid-sentence) instead of restarting from zero. Reduced motion
  // shows the whole bubble at once.
  const fullText = bubbleText(step);
  const typedRef = useRef<Partial<Record<Step, number>>>({});
  const [typedState, setTypedState] = useState<{ step: Step; text: string }>({ step: 'intro', text: '' });
  useEffect(() => {
    if (reducedMotion) {
      typedRef.current[step] = fullText.length;
      setTypedState({ step, text: fullText });
      return undefined;
    }
    let index = Math.min(typedRef.current[step] ?? 0, fullText.length);
    typedRef.current[step] = index;
    setTypedState({ step, text: fullText.slice(0, index) });
    if (index >= fullText.length) return undefined;
    const timer = window.setInterval(() => {
      index = Math.min(fullText.length, index + 2);
      typedRef.current[step] = index;
      setTypedState({ step, text: fullText.slice(0, index) });
      if (index >= fullText.length) window.clearInterval(timer);
    }, 14);
    return () => window.clearInterval(timer);
  }, [fullText, reducedMotion, step]);
  // Render from the cached progress on the very first frame after a step
  // change: a seen step appears complete immediately, an unseen one starts
  // empty (never briefly showing the previous step's sentence).
  const cachedChars = typedRef.current[step];
  const typed =
    typedState.step === step
      ? typedState.text
      : reducedMotion
        ? fullText
        : cachedChars === undefined
          ? ''
          : fullText.slice(0, Math.min(cachedChars, fullText.length));

  const progress = STEP_COUNT[step] ?? 0;

  const goNext = () => {
    setError('');
    const index = STEP_ORDER.indexOf(step);
    if (index < STEP_ORDER.length - 1) setStep(STEP_ORDER[index + 1]);
  };

  const goBack = () => {
    setError('');
    const index = STEP_ORDER.indexOf(step);
    if (index > 0) setStep(STEP_ORDER[index - 1]);
  };

  const save = (skip = false) => {
    setError('');
    if (!skip && !cleanDisplayName(name)) {
      setError('Tell Pippin what to call you — a first name is enough.');
      setStep('name');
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

  const submitStep = (event: FormEvent) => {
    event.preventDefault();
    if (step === 'name' && !cleanDisplayName(name)) {
      setError('Tell Pippin what to call you — a first name is enough.');
      return;
    }
    if (step === 'ready') save(false);
    else goNext();
  };

  const continueLabel =
    step === 'intro' ? 'Ask away' : step === 'name' ? "That's me" : step === 'goal' ? 'Sounds good' : 'Perfect';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/35 backdrop-blur-sm sm:grid sm:place-items-center sm:p-4">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : SPRINGS.gentle}
        data-testid="onboarding-card"
        className="flex min-h-dvh w-full flex-col bg-card sm:min-h-0 sm:max-w-[560px] sm:rounded-[28px] sm:border sm:border-border/80 sm:shadow-xl"
      >
        {/* Progress + skip */}
        <div className="flex items-center gap-3 px-5 pt-5 sm:px-8 sm:pt-7">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={4}
            aria-valuenow={progress}
            aria-label={progress > 0 ? `Question ${progress} of 4` : 'Getting started'}
          >
            <div
              className={`h-full rounded-full bg-primary ${reducedMotion ? '' : 'transition-[width] duration-300 ease-out'}`}
              style={{ width: `${(progress / 4) * 100}%` }}
            />
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {progress > 0 ? `0${progress}/04` : 'Hi!'}
          </span>
          <button
            type="button"
            onClick={() => save(true)}
            disabled={updateProfile.isPending || saving}
            data-testid="button-onboarding-skip"
            data-busy={forge.phase === 'working'}
            className="shrink-0 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            Skip
          </button>
        </div>

        <form onSubmit={submitStep} className="flex flex-1 flex-col px-5 pb-5 sm:px-8 sm:pb-8">
          <h2 id="onboarding-title" className="sr-only">
            Meet Pippin — a few quick questions
          </h2>

          {/* Speech bubble: text is kept per step, so Back never retypes. */}
          <div className="mt-6">
            <div className="relative min-h-[74px] rounded-[20px] border-2 border-border bg-background px-5 py-4">
              <p className="text-[15px] leading-relaxed text-foreground" aria-live="polite">
                {typed}
              </p>
              <span
                aria-hidden
                className="absolute -bottom-[9px] left-12 size-4 rotate-45 border-b-2 border-r-2 border-border bg-background"
              />
            </div>
          </div>

          {/* ONE persistent Pippin actor for the whole onboarding flow. Every
              step's pose stays mounted; only opacity/scale cross-fade and
              hidden pose layers pause. Nothing remounts between steps. */}
          <div className="relative mt-3 h-[132px] w-full sm:h-[156px]">
            {STEP_ORDER.map((layerStep) => {
              const layerActive = layerStep === step;
              const sprite = (
                <RedPanda
                  pose={STEP_POSE[layerStep]}
                  active={layerActive}
                  replaySignal={layerStep === 'ready' ? replaySignal : undefined}
                  className="h-[132px] w-auto drop-shadow-[0_10px_14px_rgba(34,47,42,.16)] sm:h-[156px]"
                />
              );
              return (
                <motion.div
                  key={layerStep}
                  data-pose-step={layerStep}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  initial={false}
                  animate={{ opacity: layerActive ? 1 : 0, scale: layerActive ? 1 : 0.94 }}
                  transition={reducedMotion ? { duration: 0 } : SPRINGS.gentle}
                >
                  {layerStep === 'ready' ? (
                    <button
                      type="button"
                      onClick={() => setReplaySignal((value) => value + 1)}
                      disabled={!layerActive}
                      aria-hidden={!layerActive}
                      aria-label="Replay Pippin's celebration"
                      data-testid="button-replay-onboarding-pippin"
                      className="pointer-events-auto flex h-full w-full cursor-pointer items-center justify-center rounded-2xl bg-transparent p-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:pointer-events-none"
                    >
                      {sprite}
                    </button>
                  ) : (
                    sprite
                  )}
                </motion.div>
              );
            })}
          </div>

          <div className="grid flex-1">
            <AnimatePresence initial={false} mode="sync">
              <motion.div
                key={step}
                data-step-panel={step}
                initial={reducedMotion ? false : { opacity: 0, x: 18, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, x: -18, scale: 0.985 }}
                transition={reducedMotion ? { duration: 0 } : SPRINGS.snappy}
                className="col-start-1 row-start-1 flex flex-col"
              >
              {/* The question itself */}
              <div className="mt-2">
                {step === 'name' && (
                  <>
                    <label htmlFor="onboarding-name" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      <UserRound className="size-3.5" /> What should we call you?
                    </label>
                    <div className="flex items-center gap-3">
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
                        className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-base outline-none transition-colors focus:border-primary sm:text-sm"
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">This becomes your avatar initials. You can change it later.</p>
                  </>
                )}

                {step === 'goal' && (
                  <>
                    <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Minutes a day</p>
                    <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Minutes a day">
                      {GOALS.map(({ minutes, caption }) => (
                        <button
                          key={minutes}
                          type="button"
                          onClick={() => setGoal(minutes)}
                          aria-pressed={goal === minutes}
                          data-testid={`onboarding-goal-${minutes}`}
                          className={`min-h-[68px] rounded-2xl border-2 px-3 py-3 text-left transition-colors ${goal === minutes ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:border-primary/50'}`}
                        >
                          <span className="block text-lg font-bold leading-none">{minutes} min</span>
                          <span className="mt-1 block text-[11px] font-normal leading-tight opacity-75">{caption}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 'reminder' && (
                  <>
                    <label htmlFor="onboarding-reminder" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      <CalendarClock className="size-3.5" /> Daily reminder
                    </label>
                    <input
                      id="onboarding-reminder"
                      type="time"
                      value={reminder}
                      onChange={(event) => setReminder(event.target.value)}
                      data-testid="input-onboarding-reminder"
                      className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-base outline-none transition-colors focus:border-primary sm:text-sm"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      {REMINDER_CHIPS.map((chip) => (
                        <button
                          key={chip.value}
                          type="button"
                          onClick={() => setReminder(chip.value)}
                          aria-pressed={reminder === chip.value}
                          data-testid={`button-reminder-${chip.value}`}
                          className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${reminder === chip.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:border-primary/50'}`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">Times use your device timezone ({timezone}).</p>
                  </>
                )}

                {step === 'ready' && (
                  <div className="flex items-start gap-3 rounded-2xl bg-secondary/30 p-4">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
                    <p className="text-xs leading-relaxed text-foreground/70">
                      Miss one day and a streak freeze covers it automatically. You can buy more with gems later.
                      {' '}Your rhythm lives in <span className="font-semibold">You → Study rhythm</span> whenever you want to change it.
                    </p>
                  </div>
                )}

                {error && (
                  <p role="alert" className="mt-4 break-words text-xs text-destructive">
                    {error}
                  </p>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
          </div>

          {/* Step controls — thumb-friendly, pinned to the bottom on phones */}
          <div className="mt-auto flex items-center justify-between gap-3 pt-6">
            {step !== 'intro' ? (
              <button
                type="button"
                onClick={goBack}
                disabled={saving}
                data-testid="button-onboarding-back"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              >
                <ArrowLeft className="size-4" /> Back
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 text-[11px] font-medium text-muted-foreground/70">
                <Sparkles className="size-3.5" /> 30 seconds, promise
              </span>
            )}

            {step === 'ready' ? (
              <ForgeActionButton
                type="submit"
                phase={forge.phase}
                testId="button-onboarding-save"
                tone="primary"
                fullWidth={false}
                className="flex-1 sm:flex-none"
                workingLabel="Setting your rhythm"
                unlockLabel="Map unlocked"
                doneLabel="You're in"
                idle={
                  <>
                    Draw my first island
                    <ArrowRight className="size-4" />
                  </>
                }
              />
            ) : (
              <button
                type="submit"
                data-testid="button-onboarding-continue"
                className="btn-pop min-h-[52px] flex-1 px-6 text-sm font-semibold sm:flex-none"
              >
                {continueLabel} <ArrowRight className="btn-pop-arrow size-4" />
              </button>
            )}
          </div>
        </form>
      </motion.div>
    </div>
  );
}
