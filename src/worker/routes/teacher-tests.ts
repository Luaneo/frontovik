/**
 * The question bank and the test builder (ticket #4). Only the course's owner edits them; every
 * handler resolves the course/question/item through access.ts and answers 404 otherwise.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { CreatedResponse } from "../../shared/materials.ts";
import type { QuestionContent } from "../../shared/questions.ts";
import {
	type BankQuestion,
	DEFAULT_PASS_PERCENT,
	MAX_ATTEMPTS_LIMIT,
	MAX_QUESTION_POINTS,
	MAX_TEST_QUESTIONS,
	MAX_TIME_LIMIT_MINUTES,
	type QuestionBankResponse,
	type TestEditorResponse,
	type TestSettings,
} from "../../shared/tests.ts";
import { teacherOwnedQuestion } from "../access.ts";
import { conflict, HttpError, notFound, readJson } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import { questionInput } from "../questions.ts";
import type { AppEnv } from "../types.ts";
import {
	EMPTY_TEST_MESSAGE,
	insertDraftItem,
	ownedCourse,
	ownedItem,
	ownedModule,
} from "./teacher-authoring.ts";

const testBody = z.object({
	title: z.string().trim().min(1).max(200),
	published: z.boolean(),
	passPercent: z.int().min(1).max(100),
	questions: z
		.array(
			z.object({
				questionId: z.string().min(1).max(100),
				points: z.int().min(1).max(MAX_QUESTION_POINTS),
			}),
		)
		.max(MAX_TEST_QUESTIONS)
		.refine((list) => new Set(list.map((q) => q.questionId)).size === list.length, {
			error: "Вопрос добавлен в тест дважды",
		}),
	// Settings (#6). Missing means "no limit" / off, like a new test.
	deadline: z.iso.datetime({ offset: true }).nullable().default(null),
	timeLimitMinutes: z.int().min(1).max(MAX_TIME_LIMIT_MINUTES).nullable().default(null),
	maxAttempts: z.int().min(1).max(MAX_ATTEMPTS_LIMIT).nullable().default(null),
	showReview: z.boolean().default(false),
});

interface QuestionRow {
	id: string;
	type: QuestionContent["type"];
	prompt: string;
	data: string;
	explanation: string;
}

/** A stored question with its JSON data parsed. The data was validated when it was saved. */
export function parseQuestion(row: QuestionRow) {
	return {
		id: row.id,
		prompt: row.prompt,
		explanation: row.explanation,
		...({ type: row.type, data: JSON.parse(row.data) } as QuestionContent),
	};
}

/** The settings columns of `tests` (NULL = no limit). */
export interface SettingsRow {
	deadline: string | null;
	time_limit_minutes: number | null;
	max_attempts: number | null;
	show_review: number;
}

export function toSettings(row: SettingsRow): TestSettings {
	return {
		deadline: row.deadline,
		timeLimitMinutes: row.time_limit_minutes,
		maxAttempts: row.max_attempts,
		showReview: row.show_review === 1,
	};
}

async function ownedTest(db: D1Database, teacherId: string, itemId: string) {
	const item = await ownedItem(db, teacherId, itemId);
	if (item.kind !== "test") throw notFound("Тест не найден");
	return item;
}

async function ownedQuestion(db: D1Database, teacherId: string, questionId: string) {
	const question = await teacherOwnedQuestion(db, teacherId, questionId);
	if (!question) throw notFound("Вопрос не найден");
	return question;
}

export const teacherTestRoutes = new Hono<AppEnv>()
	.use(requireRole("teacher"))

	// ---- question bank ------------------------------------------------------------------------
	.get("/courses/:courseId/questions", async (c) => {
		const courseId = c.req.param("courseId");
		const db = c.env.DB;
		await ownedCourse(db, currentUser(c).id, courseId);
		const [course, questions, usage] = await db.batch([
			db.prepare("SELECT id, title FROM courses WHERE id = ?").bind(courseId),
			db
				.prepare(
					`SELECT id, type, prompt, data, explanation FROM questions
					 WHERE course_id = ? ORDER BY created_at, id`,
				)
				.bind(courseId),
			db
				.prepare(
					`SELECT tq.question_id, i.id AS item_id, i.title FROM test_questions tq
					 JOIN items i ON i.id = tq.item_id JOIN modules m ON m.id = i.module_id
					 WHERE m.course_id = ? ORDER BY m.position, i.position`,
				)
				.bind(courseId),
		]);
		const courseRow = course?.results[0] as { id: string; title: string } | undefined;
		if (!courseRow) throw notFound("Курс не найден");
		const usedIn = Map.groupBy(
			(usage?.results ?? []) as { question_id: string; item_id: string; title: string }[],
			(row) => row.question_id,
		);
		return c.json<QuestionBankResponse>({
			course: courseRow,
			questions: ((questions?.results ?? []) as QuestionRow[]).map((row): BankQuestion => ({
				...parseQuestion(row),
				usedIn: (usedIn.get(row.id) ?? []).map((use) => ({
					itemId: use.item_id,
					title: use.title,
				})),
			})),
		});
	})
	.post("/courses/:courseId/questions", async (c) => {
		const courseId = c.req.param("courseId");
		await ownedCourse(c.env.DB, currentUser(c).id, courseId);
		const body = await readJson(c, questionInput);
		const id = crypto.randomUUID();
		await c.env.DB.prepare(
			`INSERT INTO questions (id, course_id, type, prompt, data, explanation)
			 VALUES (?, ?, ?, ?, ?, ?)`,
		)
			.bind(id, courseId, body.type, body.prompt, JSON.stringify(body.data), body.explanation)
			.run();
		return c.json<CreatedResponse>({ id }, 201);
	})
	/** Edits apply to attempts started from now on; started attempts keep their snapshot. */
	.put("/questions/:questionId", async (c) => {
		const questionId = c.req.param("questionId");
		await ownedQuestion(c.env.DB, currentUser(c).id, questionId);
		const body = await readJson(c, questionInput);
		await c.env.DB.prepare(
			`UPDATE questions SET type = ?, prompt = ?, data = ?, explanation = ?, updated_at = ?
			 WHERE id = ?`,
		)
			.bind(
				body.type,
				body.prompt,
				JSON.stringify(body.data),
				body.explanation,
				new Date().toISOString(),
				questionId,
			)
			.run();
		return c.body(null, 204);
	})
	.delete("/questions/:questionId", async (c) => {
		const questionId = c.req.param("questionId");
		const db = c.env.DB;
		await ownedQuestion(db, currentUser(c).id, questionId);
		const used = await db
			.prepare("SELECT 1 AS found FROM test_questions WHERE question_id = ? LIMIT 1")
			.bind(questionId)
			.first();
		if (used) throw conflict("Вопрос используется в тестах. Сначала уберите его из них.");
		await db.prepare("DELETE FROM questions WHERE id = ?").bind(questionId).run();
		return c.body(null, 204);
	})

	// ---- test builder -------------------------------------------------------------------------
	.post("/modules/:moduleId/tests", async (c) => {
		const moduleId = c.req.param("moduleId");
		const db = c.env.DB;
		await ownedModule(db, currentUser(c).id, moduleId);
		const { title } = await readJson(c, testBody.pick({ title: true }));
		const id = crypto.randomUUID();
		await db.batch([
			insertDraftItem(db, id, moduleId, "test", title),
			db.prepare("INSERT INTO tests (item_id) VALUES (?)").bind(id),
		]);
		return c.json<CreatedResponse>({ id }, 201);
	})
	.get("/tests/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const item = await ownedTest(db, currentUser(c).id, itemId);
		const [test, questions] = await db.batch([
			db
				.prepare(
					`SELECT i.title, i.published, COALESCE(t.pass_percent, ?2) AS pass_percent,
						t.deadline, t.time_limit_minutes, t.max_attempts, COALESCE(t.show_review, 0) AS show_review
					 FROM items i LEFT JOIN tests t ON t.item_id = i.id WHERE i.id = ?1`,
				)
				.bind(itemId, DEFAULT_PASS_PERCENT),
			db
				.prepare(
					"SELECT question_id, points FROM test_questions WHERE item_id = ? ORDER BY position",
				)
				.bind(itemId),
		]);
		const row = test?.results[0] as
			| ({ title: string; published: number; pass_percent: number } & SettingsRow)
			| undefined;
		if (!row) throw notFound("Тест не найден");
		return c.json<TestEditorResponse>({
			test: {
				id: itemId,
				courseId: item.courseId,
				moduleId: item.moduleId,
				title: row.title,
				published: row.published === 1,
				passPercent: row.pass_percent,
				...toSettings(row),
				questions: ((questions?.results ?? []) as { question_id: string; points: number }[]).map(
					(q) => ({ questionId: q.question_id, points: q.points }),
				),
			},
		});
	})
	/** Saves the whole test at once: settings, and the questions in order with their points. */
	.put("/tests/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const item = await ownedTest(db, currentUser(c).id, itemId);
		const body = await readJson(c, testBody);
		if (body.published && body.questions.length === 0) {
			throw new HttpError(400, "bad_request", EMPTY_TEST_MESSAGE);
		}
		const ids = JSON.stringify(body.questions.map((q) => q.questionId));
		const { results } = await db
			.prepare(
				"SELECT id FROM questions WHERE course_id = ? AND id IN (SELECT value FROM json_each(?))",
			)
			.bind(item.courseId, ids)
			.all<{ id: string }>();
		// Only questions from this course's bank; anything else is "not found" for this teacher.
		if (results.length !== body.questions.length) throw notFound("Вопрос не найден");
		await db.batch([
			db
				.prepare(
					`INSERT INTO tests
						(item_id, pass_percent, deadline, time_limit_minutes, max_attempts, show_review, updated_at)
					 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
					 ON CONFLICT (item_id) DO UPDATE SET
						pass_percent = excluded.pass_percent, deadline = excluded.deadline,
						time_limit_minutes = excluded.time_limit_minutes, max_attempts = excluded.max_attempts,
						show_review = excluded.show_review, updated_at = excluded.updated_at`,
				)
				.bind(
					itemId,
					body.passPercent,
					body.deadline === null ? null : new Date(body.deadline).toISOString(),
					body.timeLimitMinutes,
					body.maxAttempts,
					Number(body.showReview),
					new Date().toISOString(),
				),
			db
				.prepare("UPDATE items SET title = ?, published = ? WHERE id = ?")
				.bind(body.title, Number(body.published), itemId),
			db.prepare("DELETE FROM test_questions WHERE item_id = ?").bind(itemId),
			db
				.prepare(
					`INSERT INTO test_questions (item_id, question_id, position, points)
					 SELECT ?1, json_extract(value, '$.questionId'), key + 1, json_extract(value, '$.points')
					 FROM json_each(?2)`,
				)
				.bind(itemId, JSON.stringify(body.questions)),
		]);
		return c.body(null, 204);
	});
