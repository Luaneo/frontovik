/**
 * Tests (tickets #4–#6): the question bank, the test builder, settings, and students' attempts.
 * Question types and grading live in ./questions.ts.
 */
import type { Answer, Answers, QuestionContent, QuestionViewContent } from "./questions.ts";

/** Pass mark of a new test, in percent of its maximum score. */
export const DEFAULT_PASS_PERCENT = 60;
export const MAX_TEST_QUESTIONS = 100;
export const MAX_QUESTION_POINTS = 100;
export const MAX_TIME_LIMIT_MINUTES = 600;
export const MAX_ATTEMPTS_LIMIT = 100;
/**
 * Answers that arrive this long after an attempt's end are still accepted (network, a slow
 * auto-submit); later ones are rejected and the attempt is closed with no answers.
 */
export const SUBMIT_GRACE_SECONDS = 30;

/** Limits a teacher sets on a test; null means "no limit". */
export interface TestSettings {
	/** ISO-8601 UTC. No attempts start after it, and running ones end at it. */
	deadline: string | null;
	timeLimitMinutes: number | null;
	maxAttempts: number | null;
	/** Students see correct answers and explanations after submitting. Off by default. */
	showReview: boolean;
}

// ---- teacher: question bank -------------------------------------------------------------------

/** What the teacher writes. The prompt is Markdown, shown through <Markdown>. */
export type QuestionInput = QuestionContent & {
	prompt: string;
	/** Shown to students only with the detailed review (#6). */
	explanation: string;
};

/** A bank question as one test uses it: with an id and its points in that test. */
export type TestQuestion = QuestionInput & { id: string; points: number };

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

export interface TestDraft extends TestSettings {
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

export interface SaveTestRequest extends TestSettings {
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
	test: TestSettings & {
		id: string;
		courseId: string;
		title: string;
		questionCount: number;
		maxScore: number;
		passPercent: number;
	};
	/** Why a new attempt can't start (deadline passed, no attempts left), or null if it can. */
	blocked: string | null;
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

/** The answer key of one question, sent only when the test allows the detailed review. */
export type QuestionSolution = QuestionContent & { explanation: string };

export interface AttemptResult {
	score: number;
	maxScore: number;
	passed: boolean;
	correctCount: number;
	/** The time ran out before the answers arrived: graded as empty. */
	expired: boolean;
	questions: {
		questionId: string;
		pointsEarned: number;
		maxPoints: number;
		correct: boolean;
		answer: Answer | null;
		/** Only with the detailed review; otherwise the key never leaves the server. */
		solution: QuestionSolution | null;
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
	/** When the attempt must be submitted (time limit or deadline), or null. */
	endsAt: string | null;
	/** The server's clock when this was sent, so the page can count down without clock skew. */
	serverNow: string;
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
