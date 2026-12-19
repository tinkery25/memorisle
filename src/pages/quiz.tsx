import { ArrowLeft, ArrowRight, Check, CircleHelp, Gem, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { presentQuiz } from '@/lib/shuffle';
import { Confetti } from '@/components/celebration';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import type { Quiz, QuizAttemptResult } from '@/lib/types';
import { useCreateQuizAttempt, useGenerateZoneQuiz, useGetIsland, useGetZone } from '@/hooks/use-memorisle';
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

export default function QuizPage() {
  const { zoneId = '' } = useParams<{ zoneId: string }>();
  const setLocation = useNavigate();
  const zone = useGetZone(zoneId);
  const island = useGetIsland(zone.data?.islandId ?? '');
  const generateQuiz = useGenerateZoneQuiz();
  const submitAttempt = useCreateQuizAttempt();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  // The server stores one canonical quiz per zone. Keep it untouched so every
  // retry can be re-shuffled from the same validated source.
  const canonicalQuiz = useRef<Quiz | null>(null);
  const showQuiz = (canonical: Quiz) => {
    canonicalQuiz.current = canonical;
    setQuiz(presentQuiz(canonical));
  };
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [startedAt] = useState(() => Date.now());
  const [submitError, setSubmitError] = useState('');
  const requestedZone = useRef<string | null>(null);
  const forge = useForgePhase(900);

  useEffect(() => {
    if (!zoneId || requestedZone.current === zoneId) return;
    requestedZone.current = zoneId;
    generateQuiz.mutate({ zoneId }, { onSuccess: (canonical) => showQuiz(canonical) });
  }, [zoneId]);

  if (zone.isError) return <AppShell><PageFrame><ErrorState detail={errorMessage(zone.error)} onRetry={() => zone.refetch()} /></PageFrame></AppShell>;
  if (generateQuiz.isError) return <AppShell><PageFrame><ErrorState detail={errorMessage(generateQuiz.error)} label="This quiz could not be prepared." onRetry={() => generateQuiz.mutate({ zoneId }, { onSuccess: (canonical) => showQuiz(canonical) })} /></PageFrame></AppShell>;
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
              <span className="font-display text-7xl">{Math.round(result.percentage)}%</span>
              <span className="pb-3 text-sm text-primary-foreground/70">{result.score} of {result.totalQuestions} correct</span>
            </div>
            {flawless && (
              <div
                data-testid="text-flawless-reward"
                className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground shadow-[0_4px_0_rgba(0,0,0,0.12)]"
              >
                <Sparkles className="size-5 shrink-0 text-accent" aria-hidden />
                <span className="font-display text-2xl leading-none tracking-[-0.02em]">Flawless:</span>
                <span className="font-mono text-sm font-semibold">+25 XP · 5 gems</span>
              </div>
            )}
            {(result.leveledUp || result.streakExtended || bestCombo >= 3 || result.isReview || result.freezeUsed) && (
              <div className="mb-6 flex flex-wrap gap-2">
                {result.leveledUp && <span className="rounded-full bg-secondary/25 px-3 py-1.5 text-[11px] font-semibold">Level {result.profile.level} reached</span>}
                {result.streakExtended && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">Flame {result.profile.currentStreak}-day streak</span>}
                {bestCombo >= 3 && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">{bestCombo} in a row</span>}
                {result.isReview && <span className="rounded-full bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-semibold">Practice - no energy used</span>}
                {result.freezeUsed && <span className="rounded-full bg-secondary/25 px-3 py-1.5 text-[11px] font-semibold">Streak freeze protected you</span>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-primary-foreground/10 p-4">
                <p className="mb-1 text-xs text-primary-foreground/60">Earned</p>
                <p className="font-mono text-lg">+{result.xpEarned} XP</p>
              </div>
              <div className="rounded-2xl bg-primary-foreground/10 p-4">
                <p className="mb-1 text-xs text-primary-foreground/60">Found</p>
                <p className="font-mono text-lg"><Gem className="mr-1 inline size-4 text-secondary" />+{result.gemsEarned}</p>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {result.isReview ? 'This was a review, so it cost no energy.' : 'One energy point used.'}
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
                setResult(null);
                setQuestionIndex(0);
                setAnswers([]);
                setSelected(null);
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

  const question = quiz.questions[questionIndex];
  const choose = (index: number) => {
    setSelected(index);
    if (submitError) setSubmitError('');
  };
  const continueQuiz = () => {
    if (selected === null) return;
    const nextAnswers = [...answers, selected];
    if (questionIndex < quiz.questions.length - 1) {
      setAnswers(nextAnswers);
      setQuestionIndex(questionIndex + 1);
      setSelected(null);
      return;
    }
    setSubmitError('');
    forge.begin();
    submitAttempt.mutate({
      data: {
        quizId: quiz.id,
        zoneId,
        answers: nextAnswers.map((answer, index) => ({
          questionIndex: index,
          selectedOption: quiz.questions[index].options[answer],
        })),
        timeSpentSeconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
      },
    }, {
      onSuccess: (attemptResult) => {
        forge.succeed();
        window.setTimeout(() => setResult(attemptResult), 560);
      },
      onError: (cause) => {
        console.error('Memorisle quiz attempt failed:', errorMessage(cause));
        forge.fail();
        setSubmitError(describeSubmitError(cause));
      },
    });
  };

  return (
    <AppShell>
      <PageFrame className="max-w-[820px]">
        <div className="mb-8 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setLocation(`/app/islands/${zone.data.islandId}`)}
            data-testid="button-quiz-back"
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground"
          >
            <ArrowLeft className="size-4" /> Leave quiz
          </button>
          <span className="font-mono text-[11px] text-muted-foreground">
            {String(questionIndex + 1).padStart(2, '0')} / {String(quiz.questions.length).padStart(2, '0')}
          </span>
        </div>
        <div className="mb-10">
          <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>{zone.data.title}</span>
            <span>{Math.round((questionIndex / quiz.questions.length) * 100)}%</span>
          </div>
          <ProgressBar value={(questionIndex / quiz.questions.length) * 100} className="h-1" />
        </div>
        <div className="mb-8 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-secondary/45 text-primary"><CircleHelp className="size-5" /></span>
          <span className="text-xs font-semibold uppercase tracking-[0.13em] text-muted-foreground">Recall the idea</span>
        </div>
        <h1 data-testid={`text-question-${question.id}`} className="mb-10 max-w-2xl font-display text-4xl leading-[1.05] tracking-[-0.035em] sm:text-5xl">{question.prompt}</h1>
        <div className="space-y-3">
          {question.options.map((option, index) => {
            const isSelected = selected === index;
            return (
              <button
                key={`${index}-${option}`}
                type="button"
                onClick={() => choose(index)}
                data-testid={`button-option-${index}`}
                className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left text-sm transition-all ${isSelected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/40'}`}
              >
                <span className={`grid size-8 shrink-0 place-items-center rounded-full border font-mono text-xs ${isSelected ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
                  {String.fromCharCode(65 + index)}
                </span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>
        {submitError && (
          <p
            role="alert"
            data-testid="text-quiz-submit-error"
            className="mt-6 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-xs leading-relaxed text-destructive"
          >
            <X className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{submitError}</span>
          </p>
        )}
        <div className="mt-8 flex justify-end">
          <ForgeActionButton
            type="button"
            phase={forge.phase}
            onClick={continueQuiz}
            disabled={selected === null}
            testId="button-submit-answer"
            tone="primary"
            fullWidth={false}
            workingLabel="Saving your progress"
            doneLabel="Session saved"
            idle={<> {questionIndex === quiz.questions.length - 1 ? 'Finish session' : 'Next question'} <ArrowRight className="size-4" /></>}
          />
        </div>
      </PageFrame>
    </AppShell>
  );
}
