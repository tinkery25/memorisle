import type { Quiz, QuizQuestion } from './types';

/**
 * Fisher-Yates shuffle. Returns a new array so callers never mutate the
 * canonical quiz that the server validated.
 */
export function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapWith]] = [copy[swapWith], copy[index]];
  }
  return copy;
}

/**
 * Randomises where each option appears for one question. The answer key lives
 * only on the server, so this shuffles the visible options and leaves
 * correctness to be revealed at submission.
 */
export function shuffleQuestionOptions(question: QuizQuestion): QuizQuestion {
  if (question.options.length < 2) return question;
  return { ...question, options: shuffle(question.options) };
}

/**
 * Builds the version of a quiz the learner sees. Options are re-shuffled on
 * every presentation so a retry does not repeat the same layout.
 */
export function presentQuiz(canonical: Quiz): Quiz {
  return {
    ...canonical,
    questions: canonical.questions.map((question) => shuffleQuestionOptions(question)),
  };
}
