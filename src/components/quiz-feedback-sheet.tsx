import { ArrowRight, Check, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { ForgeActionButton } from '@/components/forge-action-button';
import { SPRINGS } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

export type QuizFeedback = {
  selectedIndex: number;
  selectedText: string;
  isCorrect: boolean;
  correctText: string;
  explanation?: string;
};

/**
 * Bottom sheet that springs up after Check: green for right, red for wrong,
 * always showing the correct answer (and explanation when the server sent
 * one). The inner card gives a tiny shake on wrong; the badge pops on right.
 */
export function QuizFeedbackSheet({
  feedback,
  isLastQuestion,
  saving,
  submitError,
  onContinue,
}: {
  feedback: QuizFeedback;
  isLastQuestion: boolean;
  saving: boolean;
  submitError: string;
  onContinue: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const correct = feedback.isCorrect;

  return (
    <motion.div
      data-testid="quiz-feedback-sheet"
      data-result={correct ? 'correct' : 'wrong'}
      role="dialog"
      aria-labelledby="quiz-feedback-title"
      aria-describedby="quiz-feedback-answer"
      className="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
      initial={reducedMotion ? false : { y: '112%', opacity: 0.6 }}
      animate={{ y: 0, opacity: 1 }}
      exit={
        reducedMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : { y: '112%', opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }
      }
      transition={reducedMotion ? { duration: 0 } : SPRINGS.bouncy}
    >
      <div className="mx-auto w-full max-w-[780px]">
        <motion.div
          data-testid="quiz-feedback-card"
          animate={correct || reducedMotion ? { x: 0 } : { x: [0, -8, 8, -5, 5, 0] }}
          transition={correct || reducedMotion ? { duration: 0 } : { duration: 0.36, ease: 'easeInOut' }}
          className={`overflow-hidden rounded-[26px] border-2 bg-card shadow-[0_18px_44px_rgba(24,36,30,.24)] ${
            correct ? 'border-emerald-700' : 'border-red-700'
          }`}
        >
          <div
            className={`flex items-center gap-3 px-5 py-4 sm:px-7 ${
              correct ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
            }`}
          >
            <motion.span
              initial={reducedMotion ? false : { scale: 0.4, rotate: correct ? -14 : 10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={reducedMotion ? { duration: 0 } : SPRINGS.bouncy}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white/20"
            >
              {correct ? (
                <Check className="size-5" strokeWidth={3} aria-hidden />
              ) : (
                <X className="size-5" strokeWidth={3} aria-hidden />
              )}
            </motion.span>
            <div className="min-w-0">
              <p
                id="quiz-feedback-title"
                data-testid="text-feedback-title"
                className="font-display text-2xl leading-none tracking-[-0.02em]"
              >
                {correct ? 'Correct!' : 'Not quite'}
              </p>
              <p className="mt-1 text-xs text-white/85">
                {correct ? 'That idea is locked in.' : 'Here is the one to remember.'}
              </p>
            </div>
          </div>

          <div className="px-5 pb-5 pt-4 sm:px-7 sm:pb-6">
            <div
              className={`rounded-2xl border px-4 py-3 ${
                correct ? 'border-emerald-700/25 bg-emerald-700/5' : 'border-red-700/25 bg-red-700/5'
              }`}
            >
              <p className="field-label mb-1">{correct ? 'Correct answer' : 'The correct answer'}</p>
              <p
                id="quiz-feedback-answer"
                data-testid="text-feedback-correct-answer"
                className="text-sm font-semibold leading-snug"
              >
                {feedback.correctText}
              </p>
              {feedback.explanation && (
                <p
                  data-testid="text-feedback-explanation"
                  className="mt-2 text-xs leading-relaxed text-muted-foreground"
                >
                  {feedback.explanation}
                </p>
              )}
            </div>

            {submitError && (
              <p
                role="alert"
                data-testid="text-quiz-submit-error"
                className="mt-3 flex items-start gap-2 rounded-2xl border border-red-700/25 bg-red-700/5 px-4 py-3 text-xs leading-relaxed text-red-800"
              >
                <X className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{submitError}</span>
              </p>
            )}

            <div className="mt-4">
              <ForgeActionButton
                type="button"
                phase={saving ? 'working' : 'idle'}
                onClick={onContinue}
                autoFocus
                testId="button-feedback-continue"
                tone="primary"
                fullWidth
                workingLabel="Saving your progress"
                doneLabel="Session saved"
                idle={
                  isLastQuestion ? (
                    <>
                      Finish session <ArrowRight className="size-4" />
                    </>
                  ) : (
                    <>
                      Continue <ArrowRight className="size-4" />
                    </>
                  )
                }
              />
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
