import { describe, expect, it } from "vitest";
import {
	type Answer,
	gradeAttempt,
	isAnswered,
	normalizeTextAnswer,
	prepareForAttempt,
	type QuestionContent,
	type QuestionDataMap,
	QUESTION_KINDS,
	reviewData,
	shuffled,
	toView,
} from "../src/shared/questions.ts";

type Graded = QuestionContent & { id: string; points: number };

const options = [
	{ id: "a", text: "A" },
	{ id: "b", text: "B" },
	{ id: "c", text: "C" },
];

const single = (correct: string, points = 1, id = "q"): Graded => ({
	id,
	points,
	type: "single_choice",
	data: { options, correctOptionId: correct },
});
const multiple = (correct: string[], points = 1): Graded => ({
	id: "q",
	points,
	type: "multiple_choice",
	data: { options, correctOptionIds: correct },
});
const text = (accepted: string[], points = 1): Graded => ({
	id: "q",
	points,
	type: "text_answer",
	data: { acceptedAnswers: accepted },
});
const MATCHING: QuestionDataMap["matching"] = {
	left: [
		{ id: "l1", text: "Процессор" },
		{ id: "l2", text: "Память" },
		{ id: "l3", text: "Монитор" },
	],
	right: [
		{ id: "r1", text: "Выполняет команды" },
		{ id: "r2", text: "Хранит данные" },
		{ id: "r3", text: "Показывает изображение" },
		{ id: "r4", text: "Лишний вариант" },
	],
	correctPairs: [
		{ leftId: "l1", rightId: "r1" },
		{ leftId: "l2", rightId: "r2" },
		{ leftId: "l3", rightId: "r3" },
	],
};
const matching = (points = 1): Graded => ({ id: "q", points, type: "matching", data: MATCHING });

/** Points earned by one answer to one question. */
const earned = (question: Graded, answer: Answer | undefined) =>
	gradeAttempt([question], answer === undefined ? {} : { q: answer }, 60).questions[0]!;

describe("single choice", () => {
	it("gives full points only for the correct option", () => {
		const grade = gradeAttempt(
			[single("a", 2, "q1"), single("b", 3, "q2")],
			{ q1: "a", q2: "a" },
			60,
		);
		expect(grade).toEqual({
			score: 2,
			maxScore: 5,
			passed: false,
			correctCount: 1,
			questions: [
				{ questionId: "q1", pointsEarned: 2, maxPoints: 2, correct: true },
				{ questionId: "q2", pointsEarned: 0, maxPoints: 3, correct: false },
			],
		});
	});

	it("counts a missing, empty or unknown answer as wrong", () => {
		expect(earned(single("a"), undefined).pointsEarned).toBe(0);
		expect(earned(single("a"), "").pointsEarned).toBe(0);
		expect(earned(single("a"), "zzz").pointsEarned).toBe(0);
		expect(isAnswered("single_choice", undefined)).toBe(false);
		expect(isAnswered("single_choice", "")).toBe(false);
		expect(isAnswered("single_choice", "a")).toBe(true);
	});
});

describe("multiple choice", () => {
	it("gives full points only when the chosen set equals the correct set", () => {
		expect(earned(multiple(["a", "c"], 2), ["c", "a"])).toMatchObject({
			pointsEarned: 2,
			correct: true,
		});
		expect(earned(multiple(["a", "c"], 2), ["a", "c", "c"]).pointsEarned).toBe(2);
		// Partly correct is still zero: a subset, a superset, or a swap.
		expect(earned(multiple(["a", "c"], 2), ["a"]).pointsEarned).toBe(0);
		expect(earned(multiple(["a", "c"], 2), ["a", "b", "c"]).pointsEarned).toBe(0);
		expect(earned(multiple(["a", "c"], 2), ["a", "b"]).pointsEarned).toBe(0);
	});

	it("treats nothing chosen as unanswered and wrong", () => {
		expect(earned(multiple(["a"]), []).pointsEarned).toBe(0);
		expect(earned(multiple(["a"]), undefined).pointsEarned).toBe(0);
		expect(isAnswered("multiple_choice", [])).toBe(false);
		expect(isAnswered("multiple_choice", ["b"])).toBe(true);
	});
});

describe("text answer", () => {
	it("ignores case, extra spaces and ё/е", () => {
		const question = text(["операционная система", "ОС"], 2);
		expect(earned(question, "  Операционная   СИСТЕМА ").pointsEarned).toBe(2);
		expect(earned(question, "ос").pointsEarned).toBe(2);
		expect(earned(question, "Ос\t").pointsEarned).toBe(2);
		expect(earned(text(["ёжик"]), "ЕЖИК").pointsEarned).toBe(1);
		expect(earned(text(["ежик"]), "Ёжик").pointsEarned).toBe(1);
		expect(normalizeTextAnswer("  Всё\n хорошо ")).toBe("все хорошо");
	});

	it("does not guess: punctuation, other words and empty answers are wrong", () => {
		const question = text(["операционная система", "ОС"]);
		expect(earned(question, "ОС.").pointsEarned).toBe(0);
		expect(earned(question, "операционка").pointsEarned).toBe(0);
		expect(earned(question, "").pointsEarned).toBe(0);
		expect(earned(question, "   ").pointsEarned).toBe(0);
		expect(earned(question, undefined).pointsEarned).toBe(0);
		expect(isAnswered("text_answer", "   ")).toBe(false);
		expect(isAnswered("text_answer", " ос ")).toBe(true);
	});
});

describe("matching", () => {
	it("gives credit in proportion to the correct pairs", () => {
		const all = { l1: "r1", l2: "r2", l3: "r3" };
		expect(earned(matching(3), all)).toMatchObject({ pointsEarned: 3, correct: true });
		expect(earned(matching(3), { l1: "r1", l2: "r3", l3: "r2" })).toMatchObject({
			pointsEarned: 1,
			correct: false,
		});
		// 2 points × 2/3 = 1.33 (two decimals).
		expect(earned(matching(2), { l1: "r1", l2: "r2", l3: "r4" }).pointsEarned).toBe(1.33);
		expect(earned(matching(2), { l1: "r1", l2: "r2" }).pointsEarned).toBe(1.33);
	});

	it("scores empty answers and unknown ids as zero", () => {
		expect(earned(matching(3), {}).pointsEarned).toBe(0);
		expect(earned(matching(3), undefined).pointsEarned).toBe(0);
		expect(earned(matching(3), { zz: "r1", l1: "zz" }).pointsEarned).toBe(0);
		expect(isAnswered("matching", {})).toBe(false);
		expect(isAnswered("matching", { l2: "r4" })).toBe(true);
	});

	it("shuffles the right column for each attempt and renames it so ids reveal nothing", () => {
		const question = matching();
		let seed = 0.3;
		const random = () => (seed = (seed * 9301 + 0.49297) % 1);
		const prepared = prepareForAttempt(question, random);
		if (prepared.type !== "matching" || question.type !== "matching") throw new Error("type");
		const text = (id: string, items: { id: string; text: string }[]) =>
			items.find((item) => item.id === id)!.text;
		// The texts are shuffled...
		expect(prepared.data.right.map((r) => r.text).sort()).toEqual(
			question.data.right.map((r) => r.text).sort(),
		);
		expect(prepared.data.right.map((r) => r.text)).not.toEqual(
			question.data.right.map((r) => r.text),
		);
		// ...and the ids just count the shown order, so «l1 → r1» patterns are gone.
		expect(prepared.data.right.map((r) => r.id)).toEqual(["m1", "m2", "m3", "m4"]);
		// The answer key follows the renaming: every left item keeps its right text.
		for (const pair of question.data.correctPairs) {
			const renamed = prepared.data.correctPairs.find((p) => p.leftId === pair.leftId)!;
			expect(text(renamed.rightId, prepared.data.right)).toBe(
				text(pair.rightId, question.data.right),
			);
		}
		const correct = Object.fromEntries(
			prepared.data.correctPairs.map((pair) => [pair.leftId, pair.rightId]),
		);
		expect(earned(prepared, correct).correct).toBe(true);
		expect(toView(prepared)).toEqual({
			type: "matching",
			view: { left: prepared.data.left, right: prepared.data.right },
		});
	});

	it("never leaves the order unchanged", () => {
		expect(shuffled([1, 2, 3], () => 0.999)).not.toEqual([1, 2, 3]);
		expect(shuffled([1, 2], () => 0.999)).toEqual([2, 1]);
		expect(shuffled([1], () => 0.5)).toEqual([1]);
		expect(shuffled([], () => 0.5)).toEqual([]);
	});
});

describe("attempt grading", () => {
	it("passes at the pass mark exactly, without rounding the percentage", () => {
		const questions = [single("a", 3, "q1"), single("a", 2, "q2")];
		expect(gradeAttempt(questions, { q1: "a" }, 60).passed).toBe(true); // 60%
		expect(gradeAttempt(questions, { q1: "a" }, 61).passed).toBe(false);
		// 2 of 3 is 66.67%: passes 66, fails 67.
		const thirds = [single("a", 1, "q1"), single("a", 1, "q2"), single("a", 1, "q3")];
		expect(gradeAttempt(thirds, { q1: "a", q2: "a" }, 66).passed).toBe(true);
		expect(gradeAttempt(thirds, { q1: "a", q2: "a" }, 67).passed).toBe(false);
		expect(gradeAttempt([], {}, 60).passed).toBe(false);
	});

	it("hides the answer key in every type's student view", () => {
		for (const question of [single("b"), multiple(["a"]), text(["секрет"]), matching()]) {
			const view = JSON.stringify(toView(question));
			expect(view).not.toMatch(/correct|accepted|секрет/i);
		}
		const view = toView(matching());
		expect(view).toEqual({
			type: "matching",
			view: { left: MATCHING.left, right: MATCHING.right },
		});
		// A program's hidden tests stay on the server: the view has the examples and a count.
		const program: QuestionContent = {
			type: "code",
			data: {
				languages: ["python"],
				timeLimitMs: 1000,
				memoryLimitMb: 256,
				tests: [
					{ id: "t1", input: "2 3", output: "5", sample: true },
					{ id: "t2", input: "секрет", output: "тайна", sample: false },
				],
			},
		};
		expect(toView(program)).toEqual({
			type: "code",
			view: {
				languages: ["python"],
				timeLimitMs: 1000,
				memoryLimitMb: 256,
				samples: [{ id: "t1", input: "2 3", output: "5" }],
				hiddenTests: 1,
			},
		});
		expect(JSON.stringify(reviewData(program))).not.toMatch(/секрет|тайна/);
		expect(Object.keys(QUESTION_KINDS)).toEqual([
			"single_choice",
			"multiple_choice",
			"text_answer",
			"matching",
			"code",
		]);
	});
});
