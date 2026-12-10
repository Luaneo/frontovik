/**
 * Question types: the contract every type implements (tickets #4 and #5).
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
import { type CodeJudgement, type CodeLanguage, type CodeTest, passedShare } from "./code.ts";

export const QUESTION_TYPES = [
	"single_choice",
	"multiple_choice",
	"text_answer",
	"matching",
	"code",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
	single_choice: "Один правильный ответ",
	multiple_choice: "Несколько правильных ответов",
	text_answer: "Ответ текстом",
	matching: "Сопоставление",
	code: "Программа",
};

export interface ChoiceOption {
	id: string;
	text: string;
}

export interface MatchingPair {
	leftId: string;
	rightId: string;
}

/** Teacher-side data per type, including the correct answer. Never sent to a student before grading. */
export interface QuestionDataMap {
	single_choice: { options: ChoiceOption[]; correctOptionId: string };
	multiple_choice: { options: ChoiceOption[]; correctOptionIds: string[] };
	/** Every accepted form, compared after normalizeTextAnswer(). */
	text_answer: { acceptedAnswers: string[] };
	/** One right item per left item; extra right items are distractors. */
	matching: { left: ChoiceOption[]; right: ChoiceOption[]; correctPairs: MatchingPair[] };
	/** A program checked on tests (#13); hidden tests never leave the server. */
	code: {
		languages: CodeLanguage[];
		timeLimitMs: number;
		memoryLimitMb: number;
		tests: CodeTest[];
	};
}

/** What a student sees while answering. */
export interface QuestionViewMap {
	single_choice: { options: ChoiceOption[] };
	multiple_choice: { options: ChoiceOption[] };
	text_answer: Record<string, never>;
	/** `right` is in the attempt's own shuffled order. */
	matching: { left: ChoiceOption[]; right: ChoiceOption[] };
	code: {
		languages: CodeLanguage[];
		timeLimitMs: number;
		memoryLimitMb: number;
		samples: { id: string; input: string; output: string }[];
		hiddenTests: number;
	};
}

/** A student's answer per type. An unanswered question is simply missing from the answers. */
export interface AnswerMap {
	/** The chosen option id. */
	single_choice: string;
	/** The chosen option ids, in any order. */
	multiple_choice: string[];
	text_answer: string;
	/** Right item id by left item id; unanswered rows are missing. */
	matching: Record<string, string>;
	/** The program; `judgement` is added by the server when it grades the attempt. */
	code: { language: CodeLanguage; source: string; judgement?: CodeJudgement };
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
	/**
	 * Optional: adapts the data for one attempt when it starts (matching shuffles its right
	 * column). The result is stored in the attempt's snapshot, so it stays the same on reload.
	 */
	forAttempt?(data: QuestionDataMap[T], random: () => number): QuestionDataMap[T];
	/** Drops the correct answer. */
	toView(data: QuestionDataMap[T]): QuestionViewMap[T];
	/** Whether the student gave an answer at all (for the step dots and the «no answer» hint). */
	isAnswered(answer: AnswerMap[T] | undefined): boolean;
	/** The share of the question's points the answer earns, from 0 to 1. */
	score(data: QuestionDataMap[T], answer: AnswerMap[T] | undefined): number;
	/**
	 * Optional: what the detailed review may show of the data (all of it by default). Programming
	 * questions keep their hidden tests hidden.
	 */
	forReview?(data: QuestionDataMap[T]): QuestionDataMap[T];
}

/**
 * Text answers are compared after this: trimmed, inner whitespace collapsed to one space,
 * lower case, «ё» read as «е». Punctuation and units are kept: list every accepted form.
 */
export function normalizeTextAnswer(text: string): string {
	return text.trim().replace(/\s+/g, " ").toLowerCase().replaceAll("ё", "е");
}

/** A shuffled copy that never keeps the original order (when there are two or more items). */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j]!, copy[i]!];
	}
	// An unchanged order would show the matching pairs as typed: rotate by one instead.
	if (copy.length > 1 && copy.every((item, index) => item === items[index])) {
		copy.push(copy.shift()!);
	}
	return copy;
}

export const QUESTION_KINDS: { [T in QuestionType]: QuestionKind<T> } = {
	single_choice: {
		toView: ({ options }) => ({ options }),
		isAnswered: (answer) => answer !== undefined && answer !== "",
		score: (data, answer) => (answer === data.correctOptionId ? 1 : 0),
	},
	multiple_choice: {
		toView: ({ options }) => ({ options }),
		isAnswered: (answer) => (answer?.length ?? 0) > 0,
		// All or nothing: the chosen set must equal the correct set exactly.
		score: (data, answer) => {
			const chosen = new Set(answer ?? []);
			const correct = new Set(data.correctOptionIds);
			return chosen.size === correct.size && [...correct].every((id) => chosen.has(id)) ? 1 : 0;
		},
	},
	text_answer: {
		toView: () => ({}),
		isAnswered: (answer) => (answer ?? "").trim() !== "",
		score: (data, answer) => {
			const given = normalizeTextAnswer(answer ?? "");
			return given !== "" && data.acceptedAnswers.some((a) => normalizeTextAnswer(a) === given)
				? 1
				: 0;
		},
	},
	matching: {
		// Shuffles the right column and renames its items by their new position. Authored ids often
		// mirror the left column (l1 → r1), and the student's view carries the ids, so keeping them
		// would give the pairs away.
		forAttempt: (data, random) => {
			const order = shuffled(data.right, random);
			const ids = new Map(order.map((item, index) => [item.id, `m${index + 1}`]));
			return {
				left: data.left,
				right: order.map((item) => ({ ...item, id: ids.get(item.id)! })),
				correctPairs: data.correctPairs.map((pair) => ({
					leftId: pair.leftId,
					rightId: ids.get(pair.rightId)!,
				})),
			};
		},
		toView: ({ left, right }) => ({ left, right }),
		isAnswered: (answer) => Object.values(answer ?? {}).some(Boolean),
		// Partial credit: the share of left items matched correctly.
		score: (data, answer) => {
			if (data.left.length === 0) return 0;
			const right = data.correctPairs.filter((pair) => answer?.[pair.leftId] === pair.rightId);
			return right.length / data.left.length;
		},
	},
	code: {
		toView: ({ languages, timeLimitMs, memoryLimitMb, tests }) => ({
			languages,
			timeLimitMs,
			memoryLimitMb,
			samples: tests
				.filter((t) => t.sample)
				.map(({ id, input, output }) => ({ id, input, output })),
			hiddenTests: tests.filter((t) => !t.sample).length,
		}),
		isAnswered: (answer) => (answer?.source ?? "").trim() !== "",
		// Partial credit: the share of tests passed. The server judged them at submit.
		score: (data, answer) => passedShare(data.tests, answer?.judgement),
		forReview: (data) => ({ ...data, tests: data.tests.filter((t) => t.sample) }),
	},
};

/** The registry entry for a question's type. (One cast, because TS can't correlate the union.) */
function kindOf(type: QuestionType): QuestionKind<QuestionType> {
	return QUESTION_KINDS[type] as QuestionKind<QuestionType>;
}

export function toView(question: QuestionContent): QuestionViewContent {
	return {
		type: question.type,
		view: kindOf(question.type).toView(question.data),
	} as QuestionViewContent;
}

/** The question as frozen into a new attempt (see QuestionKind.forAttempt). */
export function prepareForAttempt<Q extends QuestionContent>(
	question: Q,
	random: () => number = Math.random,
): Q {
	const kind = kindOf(question.type);
	return kind.forAttempt ? { ...question, data: kind.forAttempt(question.data, random) } : question;
}

/** The question's data as the detailed review shows it (see QuestionKind.forReview). */
export function reviewData<Q extends QuestionContent>(question: Q): Q["data"] {
	const kind = kindOf(question.type);
	return kind.forReview ? kind.forReview(question.data) : question.data;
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
