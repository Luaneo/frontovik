/**
 * Server-side validation for each question type (the zod part of the contract in
 * src/shared/questions.ts): the teacher's data, and a student's answer.
 */
import { z } from "zod";
import { CODE_LANGUAGES, CODE_LIMITS } from "../shared/code.ts";
import type { AnswerMap, QuestionDataMap, QuestionType } from "../shared/questions.ts";

const MAX_ITEMS = 10;

const itemId = z.string().trim().min(1).max(64);
const itemText = z.string().trim().min(1).max(500);

/** 2–10 labelled items with distinct ids. */
const items = (duplicateMessage: string) =>
	z
		.array(z.object({ id: itemId, text: itemText }))
		.min(2)
		.max(MAX_ITEMS)
		.refine((list) => new Set(list.map((item) => item.id)).size === list.length, {
			error: duplicateMessage,
		});

const options = items("Варианты ответа повторяются");

const testText = z.string().max(CODE_LIMITS.maxTestChars);
const intIn = ({ min, max }: { min: number; max: number }) => z.int().min(min).max(max);

/** Parts of a programming question, shared with the teacher's check of a reference solution. */
export const codeParts = {
	language: z.enum(CODE_LANGUAGES),
	source: z.string().max(CODE_LIMITS.maxSourceChars),
	timeLimitMs: intIn(CODE_LIMITS.timeLimitMs),
	memoryLimitMb: intIn(CODE_LIMITS.memoryLimitMb),
	tests: z
		.array(z.object({ id: itemId, input: testText, output: testText, sample: z.boolean() }))
		.max(CODE_LIMITS.maxTests)
		.refine((tests) => tests.length > 0, { error: "Добавьте хотя бы один тест" })
		.refine((tests) => new Set(tests.map((t) => t.id)).size === tests.length, {
			error: "Тесты повторяются",
		}),
};

export const QUESTION_SCHEMAS: {
	[T in QuestionType]: { data: z.ZodType<QuestionDataMap[T]>; answer: z.ZodType<AnswerMap[T]> };
} = {
	single_choice: {
		data: z
			.object({ options, correctOptionId: itemId })
			.refine((data) => data.options.some((option) => option.id === data.correctOptionId), {
				error: "Отметьте правильный вариант ответа",
			}),
		answer: itemId,
	},
	multiple_choice: {
		data: z
			.object({ options, correctOptionIds: z.array(itemId).max(MAX_ITEMS) })
			.refine((data) => data.correctOptionIds.length > 0, {
				error: "Отметьте хотя бы один правильный вариант",
			})
			.refine(
				(data) =>
					new Set(data.correctOptionIds).size === data.correctOptionIds.length &&
					data.correctOptionIds.every((id) => data.options.some((option) => option.id === id)),
				{ error: "Правильные варианты должны быть среди вариантов ответа" },
			),
		answer: z.array(itemId).max(MAX_ITEMS),
	},
	text_answer: {
		data: z.object({
			acceptedAnswers: z.array(z.string().trim().min(1).max(200)).min(1).max(20),
		}),
		answer: z.string().max(500),
	},
	matching: {
		data: z
			.object({
				left: items("Левые элементы повторяются"),
				right: items("Правые элементы повторяются"),
				correctPairs: z.array(z.object({ leftId: itemId, rightId: itemId })).max(MAX_ITEMS),
			})
			.refine(
				({ left, right, correctPairs }) =>
					// Exactly one pair per left item, each right item in at most one pair.
					correctPairs.length === left.length &&
					left.every((l) => correctPairs.filter((p) => p.leftId === l.id).length === 1) &&
					correctPairs.every((p) => right.some((r) => r.id === p.rightId)) &&
					new Set(correctPairs.map((p) => p.rightId)).size === correctPairs.length,
				{ error: "У каждого левого элемента должна быть своя пара справа" },
			),
		answer: z.record(itemId, itemId),
	},
	code: {
		data: z
			.object({
				languages: z.array(codeParts.language).max(CODE_LANGUAGES.length),
				timeLimitMs: codeParts.timeLimitMs,
				memoryLimitMb: codeParts.memoryLimitMb,
				tests: codeParts.tests,
			})
			.refine((data) => data.languages.length > 0, { error: "Разрешите хотя бы один язык" })
			.refine((data) => new Set(data.languages).size === data.languages.length, {
				error: "Языки повторяются",
			}),
		// Strict: a judgement comes only from the server, never with the student's answer.
		answer: z.strictObject({ language: codeParts.language, source: codeParts.source }),
	},
};

const common = {
	prompt: z.string().trim().min(1).max(2000),
	explanation: z.string().trim().max(2000).default(""),
};

/** A question as the teacher sends it. Add each new type to this list. */
export const questionInput = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("single_choice"),
		data: QUESTION_SCHEMAS.single_choice.data,
		...common,
	}),
	z.object({
		type: z.literal("multiple_choice"),
		data: QUESTION_SCHEMAS.multiple_choice.data,
		...common,
	}),
	z.object({ type: z.literal("text_answer"), data: QUESTION_SCHEMAS.text_answer.data, ...common }),
	z.object({ type: z.literal("matching"), data: QUESTION_SCHEMAS.matching.data, ...common }),
	z.object({ type: z.literal("code"), data: QUESTION_SCHEMAS.code.data, ...common }),
]);

/**
 * Prompts of bank questions by id. Lane A's interface for statistics (Lane B reads events, whose
 * `test_graded` payload carries only question ids, and must not query the questions table).
 */
export async function questionPrompts(
	db: D1Database,
	ids: readonly string[],
): Promise<Map<string, string>> {
	if (ids.length === 0) return new Map();
	const { results } = await db
		.prepare("SELECT id, prompt FROM questions WHERE id IN (SELECT value FROM json_each(?))")
		.bind(JSON.stringify(ids))
		.all<{ id: string; prompt: string }>();
	return new Map(results.map((row) => [row.id, row.prompt]));
}
