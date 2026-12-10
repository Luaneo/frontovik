/**
 * Question types: the contract every type implements (ticket #4 adds single choice, #5 the rest).
 *
 * A type supplies four things:
 * - here, pure and shared with the browser: its data (with the correct answer), the view a student
 *   gets while answering (without it), its answer shape, and `toView` / `isAnswered` / `score`.
 *   The server grades with these, and the landing demo (#12) reuses them, so the rules exist once;
 * - in src/worker/questions.ts: zod schemas for the teacher's data and the student's answer;
 * - in src/client/questions/: an authoring form, an answer input and a review view.
 * Each registry is typed `{ [T in QuestionType]: … }`, so typecheck fails until a new type has all
 * of its parts.
 */

export const QUESTION_TYPES = ["single_choice"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
	single_choice: "Один правильный ответ",
};

export interface ChoiceOption {
	id: string;
	text: string;
}

/** Teacher-side data per type, including the correct answer. Never sent to a student before grading. */
export interface QuestionDataMap {
	single_choice: { options: ChoiceOption[]; correctOptionId: string };
}

/** What a student sees while answering. */
export interface QuestionViewMap {
	single_choice: { options: ChoiceOption[] };
}

/** A student's answer per type. An unanswered question is simply missing from the answers. */
export interface AnswerMap {
	single_choice: string;
}

export type Answer = AnswerMap[QuestionType];
/** Answers of one attempt, by question id. */
export type Answers = Partial<Record<string, Answer>>;

/** A question's type-specific part, with the correct answer. */
export type QuestionContent = {
	[T in QuestionType]: { type: T; data: QuestionDataMap[T] };
}[QuestionType];

/** A question's type-specific part as a student sees it while answering. */
export type QuestionViewContent = {
	[T in QuestionType]: { type: T; view: QuestionViewMap[T] };
}[QuestionType];

export interface QuestionKind<T extends QuestionType> {
	/** Drops the correct answer. */
	toView(data: QuestionDataMap[T]): QuestionViewMap[T];
	/** Whether the student gave an answer at all (for the step dots and the «no answer» hint). */
	isAnswered(answer: AnswerMap[T] | undefined): boolean;
	/** The share of the question's points the answer earns, from 0 to 1. */
	score(data: QuestionDataMap[T], answer: AnswerMap[T] | undefined): number;
}

export const QUESTION_KINDS: { [T in QuestionType]: QuestionKind<T> } = {
	single_choice: {
		toView: ({ options }) => ({ options }),
		isAnswered: (answer) => answer !== undefined && answer !== "",
		score: (data, answer) => (answer === data.correctOptionId ? 1 : 0),
	},
};

/** The registry entry for a question's type. (One cast, because TS can't correlate the union.) */
function kindOf(type: QuestionType): QuestionKind<QuestionType> {
	return QUESTION_KINDS[type] as QuestionKind<QuestionType>;
}

export function toView(question: QuestionContent): QuestionViewContent {
	return { type: question.type, view: kindOf(question.type).toView(question.data) };
}

export function isAnswered(type: QuestionType, answer: Answer | undefined): boolean {
	return kindOf(type).isAnswered(answer);
}

export interface GradedQuestion {
	questionId: string;
	pointsEarned: number;
	maxPoints: number;
	/** Full points: the answer is right. */
	correct: boolean;
}

export interface Grade {
	score: number;
	maxScore: number;
	passed: boolean;
	correctCount: number;
	questions: GradedQuestion[];
}

/** Points are kept to two decimals (partial credit can produce fractions). */
const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Grades an attempt. Passed when score / maxScore * 100 >= passPercent, compared without
 * rounding the percentage.
 */
export function gradeAttempt(
	questions: ReadonlyArray<QuestionContent & { id: string; points: number }>,
	answers: Answers,
	passPercent: number,
): Grade {
	const graded = questions.map((question): GradedQuestion => {
		const share = Math.min(
			1,
			Math.max(0, kindOf(question.type).score(question.data, answers[question.id])),
		);
		return {
			questionId: question.id,
			pointsEarned: round2(question.points * share),
			maxPoints: question.points,
			correct: share === 1,
		};
	});
	const score = round2(graded.reduce((sum, q) => sum + q.pointsEarned, 0));
	const maxScore = graded.reduce((sum, q) => sum + q.maxPoints, 0);
	return {
		score,
		maxScore,
		passed: maxScore > 0 && score * 100 >= passPercent * maxScore,
		correctCount: graded.filter((q) => q.correct).length,
		questions: graded,
	};
}
