import assert from 'node:assert/strict';
import test from 'node:test';
import { presentQuiz, shuffleQuestionOptions } from './shuffle.ts';
import type { Quiz, QuizQuestion } from './types';

const question: QuizQuestion = {
  id: 'q-1',
  prompt: 'Simplify 2x + 3x.',
  options: ['5x', '6x', '5x2', 'x'],
};

function buildQuiz(): Quiz {
  return {
    id: 'quiz-1',
    zoneId: 'zone-1',
    questions: [
      question,
      { ...question, id: 'q-2', prompt: 'Solve x + 4 = 9.', options: ['4', '5', '13', '-5'] },
      { ...question, id: 'q-3', prompt: 'LCM of 6 and 8?', options: ['12', '24', '48', '2'] },
    ],
  };
}

test('a presented question keeps every option and never exposes a key', () => {
  const presented = shuffleQuestionOptions(question);
  assert.deepEqual([...presented.options].sort(), [...question.options].sort());
  assert.equal('correctOption' in presented, false);
  assert.equal(presented.prompt, question.prompt);
});

test('every option is preserved and never duplicated', () => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const presented = shuffleQuestionOptions(question);
    assert.deepEqual([...presented.options].sort(), [...question.options].sort());
  }
});

test('a one-option question is left untouched', () => {
  const single = { ...question, options: ['only'] };
  assert.equal(shuffleQuestionOptions(single), single);
});

test('presentQuiz re-shuffles every question without mutating the canonical quiz', () => {
  const canonical = buildQuiz();
  const first = presentQuiz(canonical);
  const second = presentQuiz(canonical);

  first.questions.forEach((presentedQuestion, index) => {
    assert.deepEqual(
      [...presentedQuestion.options].sort(),
      [...canonical.questions[index].options].sort(),
    );
  });
  second.questions.forEach((presentedQuestion, index) => {
    assert.deepEqual(
      [...presentedQuestion.options].sort(),
      [...canonical.questions[index].options].sort(),
    );
  });
  assert.deepEqual(canonical, buildQuiz());
  assert.notEqual(first.questions, canonical.questions);
});
