/**
 * Server-side validation for each question type (the zod part of the contract in
 * src/shared/questions.ts): the teacher's data, and a student's answer.
 */
import { z } from "zod";
import type { AnswerMap, QuestionDataMap, QuestionType } from "../shared/questions.ts";

const optionId = z.string().trim().min(1).max(64);
const options = z
	.array(z.object({ id: optionId, text: z.string().trim().min(1).max(500) }))
	.min(2)
	.max(10)
	.refine((list) => new Set(list.map((option) => option.id)).size === list.length, {
		error: "Варианты ответа повторяются",
	});

export const QUESTION_SCHEMAS: {
	[T in QuestionType]: { data: z.ZodType<QuestionDataMap[T]>; answer: z.ZodType<AnswerMap[T]> };
} = {
	single_choice: {
		data: z
			.object({ options, correctOptionId: optionId })
			.refine((data) => data.options.some((option) => option.id === data.correctOptionId), {
				error: "Отметьте правильный вариант ответа",
			}),
		answer: optionId,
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
]);
