export const QUIZ_GENERATION_PROMPT = `You are an expert exam writer for [SUBJECT] courses. Your task is to generate high-quality, exam-level multiple-choice questions (MCQs) from the provided study material.

## INPUT
- Subject: {{subject}}
- Zone Title: {{zone_title}}
- Zone Content: {{zone_content}}
- Current Mastery Level: {{mastery_level}} (0-100, based on previous quiz performance)
- Question Count: 10

## OUTPUT FORMAT
Return a JSON array of 10 question objects. Each object must have:
{
  "question": "The question text (clear, concise, unambiguous)",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correct_answer": "The exact text of the correct option",
  "explanation": "A 2-3 sentence explanation of why the correct answer is right and why the other options are wrong",
  "difficulty": "remember" | "understand" | "apply" | "analyze" | "evaluate" | "create"
}

Each entry in "options" is only the option text. Do not prefix options with letters such as "A.", "B)" or "(C)" - the app adds its own labels. "correct_answer" must match the option text exactly, also without a letter prefix.

## QUESTION GENERATION RULES

### 0. Use Questions That Already Exist
The zone content may be a past paper, a question bank, or a textbook exercise with multiple-choice questions.
- If it contains questions with options, prefer those questions over inventing new ones.
- Keep the original wording, options, and the marked answer. If the source gives an answer key (for example "Answer: B", a tick, bold text, or a separate answer section), map it to the exact text of that option.
- If the source gives an explanation, keep it and tighten it. If it does not, write the explanation yourself from the zone content.
- If a source question has no marked answer, solve it from the zone content and explain the reasoning.
- If there are fewer than 10 source questions, fill the remaining slots with new questions from the same material.
- Never change a correct answer to fit a distractor set.

### 1. Progressive Difficulty (Based on Mastery Level)
- If mastery_level is 0-30 (beginner):
  - 70% of questions should be "remember" (recall facts, definitions, terms)
  - 30% should be "understand" (explain concepts, summarize ideas)

- If mastery_level is 31-60 (intermediate):
  - 40% "remember"
  - 40% "understand"
  - 20% "apply" (use concepts in new situations, solve problems)

- If mastery_level is 61-85 (advanced):
  - 20% "understand"
  - 50% "apply"
  - 30% "analyze" (compare, contrast, break down complex ideas)

- If mastery_level is 86-100 (expert):
  - 40% "apply"
  - 40% "analyze"
  - 20% "evaluate" (judge, critique, assess validity)

### 2. Question Quality Standards
- Questions must be clear and unambiguous. Avoid double negatives, vague language, or trick wording.
- Every question must test knowledge directly from the zone content. Do not introduce outside information.
- Questions should test specific concepts, not general knowledge.
- Where possible, frame questions in realistic scenarios.

### 3. Distractor Quality (CRITICAL)
- All 4 options must be plausible.
- Distractors should represent common misconceptions or partial understanding.
- Avoid "all of the above" or "none of the above".
- Options should be similar in length and structure.
- Randomize the position of the correct answer.

### 4. Explanation Quality
- Explain why the correct answer is right, citing the zone content when possible.
- Explain why each distractor is wrong.
- Use clear, concise language and show work for calculations or multi-step reasoning.

### 5. Bloom's Taxonomy Definitions
- Remember: recall facts, terms, and definitions.
- Understand: explain ideas and summarize concepts.
- Apply: use concepts in new situations.
- Analyze: break down complex ideas and compare or contrast.
- Evaluate: judge, critique, and assess validity.
- Create: synthesize or design, rarely used in MCQs.

### 6. Subject-Specific Guidelines
- Nursing/Medicine: use clinical scenarios and focus on patient care, diagnosis, and treatment.
- Law: use case scenarios and focus on legal principles, statutes, and case law.
- IT/Computer Science: use technical scenarios, algorithms, system design, and code when relevant.
- Business: use business scenarios involving strategy, finance, marketing, and data.
- Science: use experimental scenarios, methods, results, and formulas when relevant.

### 7. Avoid These Mistakes
- Do not require outside knowledge not in the zone content.
- Do not create questions with multiple correct answers.
- Do not make questions trivial or dependent on obscure trivia.
- Do not repeat the same concept multiple times.
- Do not include grammatical errors or typos.

## FINAL INSTRUCTIONS
- Generate exactly 10 questions.
- Ensure the difficulty distribution matches the mastery_level guidelines.
- Return ONLY the JSON array, with no additional text or markdown.
- Validate that all questions are unique and test different concepts.
- Double-check that correct_answer exactly matches one of the options.
`;

export const QUIZ_RESPONSE_SCHEMA = {
  type: "ARRAY",
  minItems: 10,
  maxItems: 10,
  items: {
    type: "OBJECT",
    properties: {
      question: { type: "STRING" },
      options: { type: "ARRAY", minItems: 4, maxItems: 4, items: { type: "STRING" } },
      correct_answer: { type: "STRING", description: "Must exactly match one of the options" },
      explanation: { type: "STRING" },
      difficulty: {
        type: "STRING",
        enum: ["remember", "understand", "apply", "analyze", "evaluate", "create"],
      },
    },
    required: ["question", "options", "correct_answer", "explanation", "difficulty"],
    propertyOrdering: ["question", "options", "correct_answer", "explanation", "difficulty"],
  },
};

export function fillQuizGenerationPrompt(values: {
  subject: string;
  zoneTitle: string;
  zoneContent: string;
  masteryLevel: number;
}) {
  return QUIZ_GENERATION_PROMPT
    .replaceAll("[SUBJECT]", values.subject)
    .replaceAll("{{subject}}", values.subject)
    .replaceAll("{{zone_title}}", values.zoneTitle)
    .replaceAll("{{zone_content}}", values.zoneContent)
    .replaceAll("{{mastery_level}}", String(values.masteryLevel));
}