import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  normalizeQuizRequest,
  parseQuizResponse,
} from "../_shared/quizValidation.ts";

type GeminiQuestion = {
  question: string;
  options: string[];
  correct_answer: string;
  explanation: string;
  difficulty: string;
};

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const validQuestions = JSON.parse(
  fixture("valid-array.json"),
) as GeminiQuestion[];

test("accepts a valid JSON array fixture", () => {
  const questions = parseQuizResponse(fixture("valid-array.json"));

  assert.equal(questions.length, 10);
  assert.deepEqual(
    questions.map((question) => question.correctOption),
    [2, 0, 3, 2, 0, 3, 1, 2, 1, 0],
  );
});


test("accepts fenced JSON from Gemini", () => {
  assert.equal(parseQuizResponse(fixture("fenced-json.txt")).length, 10);
});

test("accepts a response wrapped in a questions property", () => {
  assert.equal(parseQuizResponse(fixture("wrapped-questions.json")).length, 10);
});

test("rejects malformed Gemini output", () => {
  assert.throws(
    () => parseQuizResponse(fixture("malformed-output.txt")),
    SyntaxError,
  );
});

test("rejects fewer than 10 questions", () => {
  assert.throws(
    () => parseQuizResponse(JSON.stringify(validQuestions.slice(0, 9))),
    /exactly 10 quiz questions/,
  );
});

test("rejects more than 10 questions", () => {
  assert.throws(
    () =>
      parseQuizResponse(JSON.stringify([...validQuestions, validQuestions[0]])),
    /exactly 10 quiz questions/,
  );
});

test("rejects questions that do not have exactly four string options", () => {
  const malformed = structuredClone(validQuestions);
  malformed[3].options = ["Only", "three", "options"];

  assert.throws(
    () => parseQuizResponse(JSON.stringify(malformed)),
    /Quiz question 4 does not match the required format/,
  );
});

test("rejects unknown difficulty values", () => {
  const malformed = structuredClone(validQuestions);
  malformed[5].difficulty = "impossible";

  assert.throws(
    () => parseQuizResponse(JSON.stringify(malformed)),
    /Quiz question 6 does not match the required format/,
  );
});

test("rejects correct answers that do not match an option", () => {
  const malformed = structuredClone(validQuestions);
  malformed[7].correct_answer = "Not one of the options";

  assert.throws(
    () => parseQuizResponse(JSON.stringify(malformed)),
    /Quiz question 8 has no matching correct answer/,
  );
});

test("maps correct-answer text to an index without reordering options", () => {
  const parsed = parseQuizResponse(fixture("valid-array.json"));

  for (const [index, question] of parsed.entries()) {
    assert.deepEqual(question.options, validQuestions[index].options);
    assert.equal(
      question.correctOption,
      validQuestions[index].options.indexOf(
        validQuestions[index].correct_answer,
      ),
    );
  }
});

test("keeps the legacy chunkText request input compatible", () => {
  assert.deepEqual(
    normalizeQuizRequest({ chunkText: "Legacy study content" }),
    {
      subject: "general study",
      zoneTitle: "Study zone",
      zoneContent: "Legacy study content",
      masteryLevel: 0,
    },
  );
});