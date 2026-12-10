/**
 * Tests (ticket #4): the question bank, the test builder, and students' attempts.
 * Question types and grading live in ./questions.ts.
 */
import type { Answer, Answers, QuestionContent, QuestionViewContent } from "./questions.ts";

/** Pass mark of a new test, in percent of its maximum score. */
export const DEFAULT_PASS_PERCENT = 60;
export const MAX_TEST_QUESTIONS = 100;
export const MAX_QUESTION_POINTS = 100;

// ---- teacher: question bank -------------------------------------------------------------------

/** What the teacher writes. The prompt is Markdown, shown through <Markdown>. */
export type QuestionInput = QuestionContent & {
	prompt: string;
	/** Shown to students only with the detailed review (#6). */
	explanation: string;
};

export type BankQuestion = QuestionInput & {
	id: string;
	/** Tests that use the question; such a question can't be deleted. */
	usedIn: { itemId: string; title: string }[];
};

export interface QuestionBankResponse {
	course: { id: string; title: string };
	questions: BankQuestion[];
}

// ---- teacher: test builder --------------------------------------------------------------------

export interface TestQuestionRef {
	questionId: string;
	points: number;
}

export interface TestDraft {
	id: string;
	courseId: string;
	moduleId: string;
	title: string;
	published: boolean;
	passPercent: number;
	questions: TestQuestionRef[];
}

export interface TestEditorResponse {
	test: TestDraft;
}

export interface SaveTestRequest {
	title: string;
	published: boolean;
	passPercent: number;
	/** In test order; a question appears once. */
	questions: TestQuestionRef[];
}

// ---- student ----------------------------------------------------------------------------------

export interface AttemptSummary {
	id: string;
	attemptNumber: number;
	startedAt: string;
	/** null while the attempt is in progress; score and passed are null then too. */
	submittedAt: string | null;
	score: number | null;
	maxScore: number;
	passed: boolean | null;
}

export interface StudentTestResponse {
	test: {
		id: string;
		courseId: string;
		title: string;
		questionCount: number;
		maxScore: number;
		passPercent: number;
	};
	/** Oldest first. */
	attempts: AttemptSummary[];
	/** The best submitted attempt: it is the one that counts. */
	best: AttemptSummary | null;
}

export interface StartAttemptResponse {
	attemptId: string;
}

export type AttemptQuestion = QuestionViewContent & {
	id: string;
	prompt: string;
	points: number;
};

export interface AttemptResult {
	score: number;
	maxScore: number;
	passed: boolean;
	correctCount: number;
	questions: {
		questionId: string;
		pointsEarned: number;
		maxPoints: number;
		correct: boolean;
		answer: Answer | null;
	}[];
}

export interface StudentAttempt {
	id: string;
	testId: string;
	courseId: string;
	title: string;
	attemptNumber: number;
	passPercent: number;
	maxScore: number;
	startedAt: string;
	submittedAt: string | null;
	/** Frozen when the attempt started; never includes correct answers. */
	questions: AttemptQuestion[];
	/** null until the attempt is submitted. */
	result: AttemptResult | null;
}

export interface AttemptResponse {
	attempt: StudentAttempt;
}

export interface SubmitAttemptRequest {
	answers: Answers;
}
