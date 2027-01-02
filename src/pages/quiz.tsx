import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Flame,
  Gem,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { presentQuiz } from '@/lib/shuffle';
import { Confetti } from '@/components/celebration';
import { ForgeActionButton } from '@/components/forge-action-button';
import { QuizFeedbackSheet, type QuizFeedback } from '@/components/quiz-feedback-sheet';
import { QuizPippin } from '@/components/quiz-pippin';
import { OutOfEnergyScreen } from '@/components/out-of-energy-screen';
import type { Quiz, QuizAttemptResult } from '@/lib/types';
import {
  useCreateQuizAttempt,
  useGenerateZoneQuiz,
  useGetIsland,
  useGetQuizAccess,
  useGetZone,
  useRefillEnergyWithGems,
} from '@/hooks/use-memorisle';
import { checkQuizAnswer, recordPracticeStart } from '@/lib/api';
import {
  ENERGY_FREE_PASS_THRESHOLD_PCT,
  ZERO_ENERGY_XP_MULTIPLIER,
  energyOutcomeNote,
  freePassBriefingCopy,
  resolveEnergyOutcome,
  zeroEnergyBriefingCopy,
} from '@/lib/energy';
import { SPRINGS } from '@/lib/motion';
import {
  QUIZ_CHECK_MIN_MS,
  checkErrorMessage,
  countUpValue,
  feedbackReactionPose,
  playFeedbackSound,
  primeFeedbackAudio,
  readSoundMuted,
  resultReactionPose,
  triggerHaptic,
  wait,
  warmFeedbackAudio,
  withSingleRetry,
  writeSoundMuted,
} from '@/lib/quiz-feedback';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { ZoneCrossing } from '@/components/zone-crossing';
import { AppShell, PageFrame, ProgressBar } from '@/components/memorisle-shell';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';

function describeSubmitError(cause: unknown) {
  const detail = errorMessage(cause);
  if (/quiz was not found/i.test(detail)) {
    return 'That quiz session has expired. Refresh the page to load a fresh set of questions.';
  }
  return detail || 'We could not save this session. Your answers are still here — try again.';
}

type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'muted';

const OPTION_CLASS: Record<OptionState, string> = {
  idle: 'border-border bg-card hover:border-primary/40',
  selected: 'border-primary bg-primary/5',
  correct: 'border-emerald-700 bg-emerald-700/10',
  wrong: 'border-red-700 bg-red-700/10',
  muted: 'border-border/60 bg-card opacity-55',
};

const OPTION_BADGE_CLASS: Record<OptionState, string> = {
  idle: 'border-border text-muted-foreground',
  selected: 'border-primary bg-primary/10 text-primary',
  correct: 'border-emerald-700 bg-emerald-700 text-white',
  wrong: 'border-red-700 bg-red-700 text-white',
  muted: 'border-border text-muted-foreground',
};

/**
 * End-of-quiz beat: the XP total counts up while Pippin reacts to the score,
 * then the existing result screen takes over. Reduced motion shows the final
 * total immediately.
 */
function XpCountUp({ result, onComplete }: { result: QuizAttemptResult; onComplete: () => void }) {
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(() => (reducedMotion ? result.xpEarned : 0));
  const [finished, setFinished] = useState(reducedMotion);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (reducedMotion) {
      setShown(result.xpEarned);
      setFinished(true);
      const timer = window.setTimeout(() => onCompleteRef.current(), 420);
      return () => window.clearTimeout(timer);
    }
    const duration = 950;
    const holdMs = 420;
    const start = performance.now();
    let frame = 0;
    let timer = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setShown(countUpValue(result.xpEarned, progress));
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick);
        return;
      }
      setFinished(true);
      timer = window.setTimeout(() => onCompleteRef.current(), holdMs);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [reducedMotion, result.xpEarned]);

  return (
    <div
      data-testid="quiz-xp-countup"
      data-complete={finished ? 'true' : 'false'}
      className="relative flex min-h-[60vh] flex-col items-center justify-center overflow-hidden rounded-[26px] border border-border/80 bg-card px-6 py-10 text-center"
    >
      <QuizPippin pose={resultReactionPose(result.percentage)} className="h-[132px] w-[152px]" />
      <p className="mt-4 field-label text-accent">Session complete</p>
      <p
        data-testid="text-xp-countup"
        className="mt-2 font-display text-6xl leading-none tracking-[-0.04em] tabular-nums"
      >
        +{shown} XP
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        {result.score} of {result.totalQuestions} correct · +{result.gemsEarned} gems
      </p>
    </div>
  );
}

export default function QuizPage() {
  const { zoneId = '' } = useParams<{ zoneId: string }>();
  const setLocation = useNavigate();
  const reducedMotion = useReducedMotion();
  const zone = useGetZone(zoneId);
  const island = useGetIsland(zone.data?.islandId ?? '');
  const access = useGetQuizAccess(zoneId);
  const generateQuiz = useGenerateZoneQuiz();
  const submitAttempt = useCreateQuizAttempt();
  const refillWithGems = useRefillEnergyWithGems();
  // Zone-scoped so navigating to another quiz resets the zero-energy gate.
  const [practiceStartedZone, setPracticeStartedZone] = useState<string | null>(null);
  const [refillError, setRefillError] = useState('');
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  // The server stores one canonical quiz per zone. Keep it untouched so every
  // retry can be re-shuffled from the same validated source.
  const canonicalQuiz = useRef<Quiz | null>(null);
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [pendingResult, setPendingResult] = useState<QuizAttemptResult | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  // Set as soon as Check is first pressed so the first selection can never be
  // swapped while a check is in flight, after a network error, or afterwards.
  const [lockedSelection, setLockedSelection] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<QuizFeedback | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [combo, setCombo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [soundMuted, setSoundMuted] = useState(() => readSoundMuted());
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;
  const startedAt = useRef(Date.now());
  const runToken = useRef(0);
  const checkInFlight = useRef(false);
  const submitInFlight = useRef(false);
  const requestedZone = useRef<string | null>(null);

  const resetRun = () => {
    runToken.current += 1;
    checkInFlight.current = false;
    submitInFlight.current = false;
    startedAt.current = Date.now();
    setResult(null);
    setPendingResult(null);
    setQuestionIndex(0);
    setSelected(null);
    setLockedSelection(null);
    setAnswers([]);
    setFeedback(null);
    setChecking(false);
    setCheckError('');
    setCombo(0);
    setSaving(false);
    setSubmitError('');
  };

  const showQuiz = (canonical: Quiz) => {
    canonicalQuiz.current = canonical;
    resetRun();
    setQuiz(presentQuiz(canonical));
  };

  const practiceStarted = practiceStartedZone === zoneId;
  const accessData = access.data;
  const canStartQuiz = Boolean(accessData) && (!accessData?.showOutOfEnergy || practiceStarted);

  // Do not generate a quiz while the out-of-energy screen is up: generation
  // spends AI quota and the learner may choose Refill or Not now instead.
  useEffect(() => {
    if (!zoneId || !canStartQuiz || requestedZone.current === zoneId) return;
    requestedZone.current = zoneId;
    generateQuiz.mutate({ zoneId }, { onSuccess: (canonical) => showQuiz(canonical) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneId, canStartQuiz]);

  const startQuizFromZeroEnergy = () => {
    setRefillError('');
    // Telemetry is best-effort and never blocks starting the quiz.
    void recordPracticeStart(zoneId).catch(() => undefined);
    setPracticeStartedZone(zoneId);
  };

  const refillOnZeroEnergyScreen = async () => {
    setRefillError('');
    try {
      await refillWithGems.mutateAsync();
      const next = await access.refetch();
      if (next.error) throw next.error;
    } catch (cause) {
      setRefillError(errorMessage(cause) || 'Could not refill energy. Try again.');
    }
  };

  useEffect(() => () => {
    runToken.current += 1;
  }, []);

  // AudioContext construction can be expensive on some devices/headless
  // audio stacks; warm it while idle after the quiz paints so Check stays
  // instant (the click only resumes an existing context).
  useEffect(() => {
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === 'function') {
      const id = idleWindow.requestIdleCallback(() => warmFeedbackAudio(), { timeout: 1200 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => warmFeedbackAudio(), 500);
    return () => window.clearTimeout(timer);
  }, []);

  if (zone.isError) return <AppShell><PageFrame><ErrorState detail={errorMessage(zone.error)} onRetry={() => zone.refetch()} /></PageFrame></AppShell>;

  if (!result && !pendingResult && !quiz) {
    if (access.isError) {
      return <AppShell><PageFrame><ErrorState detail={errorMessage(access.error)} label="Energy could not be checked." onRetry={() => access.refetch()} /></PageFrame></AppShell>;
    }
    if (!zone.data || access.isLoading || !access.data) {
      return <AppShell><PageFrame><LoadingState label="Checking energy for this quiz." /></PageFrame></AppShell>;
    }
    if (access.data.showOutOfEnergy && !practiceStarted) {
      return (
        <AppShell>
          <PageFrame className="max-w-[720px]">
            <OutOfEnergyScreen
              zoneTitle={zone.data.title}
              access={access.data}
              refillPending={refillWithGems.isPending}
              refillError={refillError}
              onStartQuiz={startQuizFromZeroEnergy}
              onRefill={() => void refillOnZeroEnergyScreen()}
              onNotNow={() => setLocation(`/app/islands/${zone.data!.islandId}`)}
            />
          </PageFrame>
        </AppShell>
      );
    }
    if (generateQuiz.isError) {
      return <AppShell><PageFrame><ErrorState detail={errorMessage(generateQuiz.error)} label="This quiz could not be prepared." onRetry={() => generateQuiz.mutate({ zoneId }, { onSuccess: (canonical) => showQuiz(canonical) })} /></PageFrame></AppShell>;
    }
    return <AppShell><PageFrame><LoadingState label="Preparing a focused set of questions." /></PageFrame></AppShell>;
  }

  if (!quiz || !zone.data) return <AppShell><PageFrame><LoadingState label="Preparing a focused set of questions." /></PageFrame></AppShell>;

  if (result) {
    const review = result.review ?? [];
    let run = 0;
    let bestCombo = 0;
    review.forEach((item) => {
      if (item.isCorrect) {
        run += 1;
        bestCombo = Math.max(bestCombo, run);
      } else {
        run = 0;
      }
    });
    const celebrate = result.percentage >= 80;
    const flawless = result.score === result.totalQuestions;
    const orderedZones = [...(island.data?.zones ?? [])].sort((a, b) => a.zoneOrder - b.zoneOrder);
    const completedIndex = orderedZones.findIndex((item) => item.id === zoneId);
    const allMastered =
      completedIndex >= 0 &&
      orderedZones.every((item) =>
        item.id === zoneId ? result.zoneStatus === 'mastered' : item.status === 'mastered',
      );
    const showCrossing = completedIndex >= 0 && (result.nextZoneUnlocked || allMastered);
    const destination = orderedZones[completedIndex + 1];
    const threshold = access.data?.freeScoreThresholdPct ?? ENERGY_FREE_PASS_THRESHOLD_PCT;
    const multiplier = access.data?.zeroEnergyXpMultiplier ?? ZERO_ENERGY_XP_MULTIPLIER;
    const energyOutcome = resolveEnergyOutcome(result, threshold);
    const energyNote = energyOutcomeNote(energyOutcome, threshold, multiplier);

    return (
      <AppShell>
        <PageFrame className="max-w-[720px]">
          <div className="mb-10">
            <p className="mb-3 field-label text-accent">{result.isReview ? 'Review complete' : 'Zone complete'}</p>
            <h1 className="font-display text-6xl leading-[.92] tracking-[-0.05em]">That idea<br /><em className="text-primary">moved.</em></h1>
          </div>
          <div className="relative overflow-hidden rounded-[14px] bg-primary p-7 text-primary-foreground sm:p-10">
            {celebrate && <Confetti />}
            <p className="mb-3 text-sm text-primary-foreground/65">Your result</p>
            <div className="mb-6 flex items-end gap-3">
              <span data-testid="text-result-percentage" className="font-display text-7xl">{Math.round(result.percentage)}%</span>
              <span className="pb-3 text-sm text-primary-foreground/70">{result.score} of {result.totalQuestions} correct</span>
            </div>
            {flawless && (
              <div
                data-testid="text-flawless-reward"
                className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground shadow-[0_4px_0_rgba(0,0,0,0.12)]"
              >
                <Sparkles className="size-5 shrink-0 text-accent" aria-hidden />
                <span className="font-display text-2xl leading-none tracking-[-0.02em]">Flawless:</span>
                <span className="font-mono text-sm font-semibold">
                  {energyOutcome === 'review'
                    ? 'Review - no extra rewards'
                    : `+${result.xpEarned} XP · ${result.gemsEarned} gems`}
                </span>
              </div>
            )}
            {(result.leveledUp || result.streakExtended || bestCombo >= 3 || result.isReview || result.freezeUsed || energyOutcome === 'zero_energy_practice') && (
              <div className="mb-6 flex flex-wrap gap-2">
                {result.leveledUp && <span className="rounded-full bg-secondary/25 px-3 py-1.5 text-[11px] font-semibold">Level {result.profile.level} reached</span>}
                {result.streakExtended && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">Flame {result.profile.currentStreak}-day streak</span>}
                {bestCombo >= 3 && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">{bestCombo} in a row</span>}
                {result.isReview && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">Review · 0 energy</span>}
                {energyOutcome === 'zero_energy_practice' && (
                  <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">
                    Zero-energy practice · {Math.round(multiplier * 100)}% XP · no quiz gems
                  </span>
                )}
                {result.freezeUsed && <span className="rounded-full bg-secondary/25 px-3 py-1.5 text-[11px] font-semibold">Streak freeze protected you</span>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-primary-foreground/10 p-4">
                <p className="mb-1 text-xs text-primary-foreground/60">Earned</p>
                <p data-testid="text-result-xp" className="font-mono text-lg">+{result.xpEarned} XP</p>
              </div>
              <div className="rounded-2xl bg-primary-foreground/10 p-4">
                <p className="mb-1 text-xs text-primary-foreground/60">Found</p>
                <p data-testid="text-result-gems" className="font-mono text-lg"><Gem className="mr-1 inline size-4 text-secondary" />+{result.gemsEarned}</p>
              </div>
            </div>
          </div>
          <p data-testid="text-energy-outcome" className="mt-4 text-xs text-muted-foreground">
            {energyNote}
          </p>

          {review.length > 0 && (
            <div className="mt-8 rounded-[14px] border border-border/80 bg-card p-6" data-testid="quiz-review">
              <div className="mb-5 flex items-center justify-between">
                <p className="field-label text-accent">Review the answers</p>
                <span className="font-mono text-[11px] text-muted-foreground">{result.score} / {result.totalQuestions}</span>
              </div>
              <ol className="space-y-4">
                {review.map((item) => {
                  const presented = quiz.questions[item.questionIndex];
                  const chosenIndex = answers[item.questionIndex];
                  const chosenText = presented && typeof chosenIndex === 'number'
                    ? presented.options[chosenIndex]
                    : null;
                  return (
                    <li key={item.questionIndex} className="border-t border-border/60 pt-4 first:border-0 first:pt-0">
                      <div className="flex items-start gap-3">
                        <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${item.isCorrect ? 'bg-primary text-primary-foreground' : 'bg-destructive/10 text-destructive'}`}>
                          {item.isCorrect ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{presented?.prompt ?? `Question ${item.questionIndex + 1}`}</p>
                          {!item.isCorrect && chosenText && (
                            <p className="mt-1 text-xs text-muted-foreground">Your answer: {chosenText}</p>
                          )}
                          <p className="mt-1 text-xs font-medium text-primary">Correct: {item.correctText}</p>
                          {item.explanation && (
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.explanation}</p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {showCrossing && (
            <ZoneCrossing
              completedNumber={completedIndex + 1}
              totalZones={orderedZones.length}
              destinationTitle={destination?.title}
              allMastered={allMastered}
            />
          )}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                if (canonicalQuiz.current) setQuiz(presentQuiz(canonicalQuiz.current));
                resetRun();
              }}
              data-testid="button-quiz-again"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold"
            >
              <RotateCcw className="size-4" /> Try again
            </button>
            <button
              type="button"
              onClick={() => {
                const crossing =
                  result.nextZoneUnlocked && destination
                    ? { fromId: zoneId, toId: destination.id }
                    : null;
                // Keep the crossing for the session so opening the island from
                // the dashboard later still shows the panda walking the trail.
                if (crossing) {
                  try {
                    window.sessionStorage.setItem(
                      `memorisle:panda-crossing:${zone.data?.islandId}`,
                      JSON.stringify(crossing),
                    );
                  } catch {
                    // Private mode: the router state still carries the walk.
                  }
                }
                setLocation(`/app/islands/${zone.data?.islandId}`, {
                  state: crossing ? { pandaCrossing: crossing } : null,
                });
              }}
              data-testid="button-return-island"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
            >
              Return to island <ArrowRight className="size-4" />
            </button>
          </div>
        </PageFrame>
      </AppShell>
    );
  }

  if (pendingResult) {
    return (
      <AppShell>
        <PageFrame className="max-w-[720px]">
          <XpCountUp result={pendingResult} onComplete={() => setResult(pendingResult)} />
        </PageFrame>
      </AppShell>
    );
  }

  const totalQuestions = quiz.questions.length;
  const question = quiz.questions[questionIndex];
  const completed = questionIndex + (feedback ? 1 : 0);
  const progressValue = (completed / totalQuestions) * 100;
  const pippinPose = feedback
    ? feedbackReactionPose(feedback.isCorrect ? 'correct' : 'wrong')
    : feedbackReactionPose(checking ? 'checking' : 'idle');
  const isLastQuestion = questionIndex === totalQuestions - 1;
  const briefingAccess = access.data ?? accessData;
  const briefingThreshold = briefingAccess?.freeScoreThresholdPct ?? ENERGY_FREE_PASS_THRESHOLD_PCT;
  const briefingMultiplier = briefingAccess?.zeroEnergyXpMultiplier ?? ZERO_ENERGY_XP_MULTIPLIER;
  const briefingMode = briefingAccess?.showCostBriefing
    ? 'free-pass'
    : briefingAccess?.mode === 'review'
      ? 'review'
      : practiceStarted
        ? 'zero-energy'
        : null;

  const choose = (index: number) => {
    if (checking || saving || feedback || lockedSelection !== null) return;
    setSelected(index);
    if (checkError) setCheckError('');
  };

  const checkAnswer = async () => {
    if (selected === null || checking || checkInFlight.current || saving || feedback) return;
    const token = runToken.current;
    const questionAt = questionIndex;
    const chosenIndex = selected;
    const chosenText = question.options[chosenIndex];
    const quizId = quiz.id;

    checkInFlight.current = true;
    setChecking(true);
    setLockedSelection(chosenIndex);
    setCheckError('');
    // Create/resume the AudioContext inside the click gesture so the short
    // blip can play as soon as the server answers (not needed while muted).
    if (!soundMutedRef.current) primeFeedbackAudio();
    const startedAtMs = performance.now();

    try {
      // check_quiz_answer is idempotent, so retrying a dropped response is
      // safe: the server returns the first recorded result.
      const answerResult = await withSingleRetry(() =>
        checkQuizAnswer({ quizId, questionIndex: questionAt, selectedOption: chosenText }),
      );
      // Keep the optimistic "Checking" beat visible, but well under 400 ms
      // on a fast connection; slow networks simply wait for the server.
      const elapsed = performance.now() - startedAtMs;
      if (elapsed < QUIZ_CHECK_MIN_MS) await wait(QUIZ_CHECK_MIN_MS - elapsed);
      if (runToken.current !== token) return;

      // A refresh mid-attempt can find a recorded answer from before. When the
      // server says the recorded answer was right, the correct option is the
      // recorded one, so highlight/store that option rather than the click.
      const correctIndex = question.options.indexOf(answerResult.correctText);
      const recordedIndex = answerResult.isCorrect && correctIndex >= 0 ? correctIndex : chosenIndex;
      setAnswers((previous) => {
        const next = [...previous];
        next[questionAt] = recordedIndex;
        return next;
      });
      setFeedback({
        selectedIndex: recordedIndex,
        selectedText: question.options[recordedIndex] ?? chosenText,
        isCorrect: answerResult.isCorrect,
        correctText: answerResult.correctText,
        explanation: answerResult.explanation,
      });
      setCombo((previous) => (answerResult.isCorrect ? previous + 1 : 0));
      triggerHaptic(answerResult.isCorrect);
      playFeedbackSound(answerResult.isCorrect ? 'correct' : 'wrong', soundMutedRef.current);
    } catch (cause) {
      if (runToken.current !== token) return;
      console.error('Memorisle answer check failed:', errorMessage(cause));
      setCheckError(checkErrorMessage(cause));
    } finally {
      checkInFlight.current = false;
      if (runToken.current === token) setChecking(false);
    }
  };

  const continueQuiz = () => {
    if (!feedback || saving || submitInFlight.current) return;
    if (!isLastQuestion) {
      setQuestionIndex(questionIndex + 1);
      setSelected(null);
      setLockedSelection(null);
      setFeedback(null);
      setCheckError('');
      return;
    }

    const orderedAnswers = quiz.questions.map((item, index) => {
      const answerIndex = answers[index];
      return {
        questionIndex: index,
        selectedOption: typeof answerIndex === 'number' ? item.options[answerIndex] : '',
      };
    });
    if (orderedAnswers.some((answer) => typeof answer.selectedOption !== 'string' || !answer.selectedOption)) {
      setSubmitError('Answer every question before finishing.');
      return;
    }

    const token = runToken.current;
    submitInFlight.current = true;
    setSubmitError('');
    setSaving(true);
    // Unlike check_quiz_answer, submitting an attempt is not idempotent (it
    // awards XP, gems and energy), so a failure keeps the sheet and selection
    // on screen for an explicit retry instead of risking a double submit.
    void submitAttempt.mutateAsync({
      data: {
        quizId: quiz.id,
        zoneId,
        answers: orderedAnswers,
        timeSpentSeconds: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
      },
    }).then((attemptResult) => {
      submitInFlight.current = false;
      if (runToken.current !== token) return;
      setSaving(false);
      setPendingResult(attemptResult);
    }).catch((cause) => {
      submitInFlight.current = false;
      if (runToken.current !== token) return;
      console.error('Memorisle quiz attempt failed:', errorMessage(cause));
      setSaving(false);
      setSubmitError(describeSubmitError(cause));
    });
  };

  return (
    <AppShell>
      <PageFrame className="max-w-[820px]">
        {briefingMode && (
          <div
            data-testid="quiz-cost-briefing"
            className="mb-6 rounded-2xl border border-border/80 bg-card/80 px-4 py-3 text-xs leading-relaxed text-muted-foreground"
          >
            {briefingMode === 'free-pass' && (
              <>
                <p className="font-semibold text-foreground">{freePassBriefingCopy(briefingThreshold)}</p>
                <p className="mt-0.5">
                  Below {briefingThreshold}% uses {briefingAccess?.firstAttemptEnergyCost ?? 1} energy. Reviews and repeat practice are always free.
                </p>
              </>
            )}
            {briefingMode === 'zero-energy' && (
              <p className="font-semibold text-foreground">
                {zeroEnergyBriefingCopy(briefingThreshold, briefingMultiplier)}
              </p>
            )}
            {briefingMode === 'review' && (
              <p className="font-semibold text-foreground">Review · 0 energy · 0 XP / 0 quiz gems</p>
            )}
          </div>
        )}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setLocation(`/app/islands/${zone.data.islandId}`)}
            data-testid="button-quiz-back"
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground"
          >
            <ArrowLeft className="size-4" /> Leave quiz
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !soundMuted;
                setSoundMuted(next);
                writeSoundMuted(next);
              }}
              aria-pressed={soundMuted}
              aria-label={soundMuted ? 'Unmute quiz sounds' : 'Mute quiz sounds'}
              data-testid="button-quiz-sound"
              data-muted={soundMuted ? 'true' : 'false'}
              className="grid size-9 place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            >
              {soundMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <span className="font-mono text-[11px] text-muted-foreground">
              {String(questionIndex + 1).padStart(2, '0')} / {String(totalQuestions).padStart(2, '0')}
            </span>
          </div>
        </div>

        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>{zone.data.title}</span>
            <span data-testid="text-quiz-progress">{Math.round(progressValue)}%</span>
          </div>
          <ProgressBar value={progressValue} className="h-1.5" />
        </div>

        <div className="mb-7 flex items-end justify-between gap-4">
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-xl bg-secondary/45 px-2.5 py-2 text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">
                <CircleHelp className="size-4 text-primary" /> Recall the idea
              </span>
              <AnimatePresence initial={false} mode="wait">
                {combo >= 2 && (
                  <motion.span
                    key={combo}
                    data-testid="quiz-combo"
                    initial={reducedMotion ? false : { scale: 0.55, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={
                      reducedMotion
                        ? { opacity: 0, transition: { duration: 0 } }
                        : { scale: 0.8, opacity: 0, transition: { duration: 0.08 } }
                    }
                    transition={reducedMotion ? { duration: 0 } : SPRINGS.bouncy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-accent-foreground shadow-[0_3px_0_rgba(34,47,42,.16)]"
                  >
                    <Flame className="size-3.5" aria-hidden /> {combo} in a row
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <p className="mt-3 hidden text-xs text-muted-foreground sm:block">
              {feedback
                ? feedback.isCorrect
                  ? 'Well recalled.'
                  : 'Read why, then keep moving.'
                : 'Pick one answer, then check it.'}
            </p>
          </div>
          <QuizPippin pose={pippinPose} className="h-[96px] w-[108px] shrink-0 sm:h-[112px] sm:w-[128px]" />
        </div>

        <h1 data-testid={`text-question-${question.id}`} className="mb-8 max-w-2xl font-display text-4xl leading-[1.05] tracking-[-0.035em] sm:text-5xl">{question.prompt}</h1>

        <div className="space-y-3">
          {question.options.map((option, index) => {
            const isSelected = selected === index;
            let optionState: OptionState;
            if (feedback) {
              if (option === feedback.correctText) optionState = 'correct';
              else if (index === feedback.selectedIndex) optionState = 'wrong';
              else optionState = 'muted';
            } else {
              optionState = isSelected ? 'selected' : 'idle';
            }
            const locked = checking || saving || feedback !== null || lockedSelection !== null;
            return (
              <motion.button
                key={`${question.id}-${index}-${option}`}
                type="button"
                disabled={locked}
                onClick={() => choose(index)}
                data-testid={`button-option-${index}`}
                data-state={optionState}
                data-selected={isSelected ? 'true' : 'false'}
                aria-pressed={isSelected}
                initial={false}
                animate={{ scale: optionState === 'selected' ? 1.015 : 1 }}
                whileTap={locked || reducedMotion ? undefined : { scale: 0.985 }}
                transition={reducedMotion ? { duration: 0 } : SPRINGS.snappy}
                className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left text-sm transition-colors disabled:cursor-default ${OPTION_CLASS[optionState]}`}
              >
                <motion.span
                  initial={false}
                  animate={{ scale: optionState === 'correct' || optionState === 'wrong' ? 1.08 : 1 }}
                  transition={reducedMotion ? { duration: 0 } : SPRINGS.bouncy}
                  className={`grid size-8 shrink-0 place-items-center rounded-full border font-mono text-xs ${OPTION_BADGE_CLASS[optionState]}`}
                >
                  {optionState === 'correct' ? (
                    <Check className="size-4" strokeWidth={3} aria-hidden />
                  ) : optionState === 'wrong' ? (
                    <X className="size-4" strokeWidth={3} aria-hidden />
                  ) : (
                    String.fromCharCode(65 + index)
                  )}
                </motion.span>
                <span>{option}</span>
              </motion.button>
            );
          })}
        </div>

        {checkError && (
          <div role="alert" data-testid="text-quiz-check-error" className="mt-5 flex items-start gap-2 rounded-2xl border border-red-700/25 bg-red-700/5 px-4 py-3 text-xs leading-relaxed text-red-800">
            <X className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{checkError}</span>
          </div>
        )}

        <div className="mt-7 flex justify-end">
          <ForgeActionButton
            type="button"
            phase={checking ? 'working' : 'idle'}
            onClick={() => void checkAnswer()}
            disabled={selected === null || feedback !== null}
            testId="button-check-answer"
            tone="primary"
            fullWidth={false}
            workingLabel="Checking"
            doneLabel="Checked"
            idle={<> <Check className="size-4" /> Check </>}
          />
        </div>

        <AnimatePresence>
          {feedback && (
            <QuizFeedbackSheet
              key={`feedback-${questionIndex}`}
              feedback={feedback}
              isLastQuestion={isLastQuestion}
              saving={saving}
              submitError={submitError}
              onContinue={continueQuiz}
            />
          )}
        </AnimatePresence>
      </PageFrame>
    </AppShell>
  );
}
