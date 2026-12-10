/**
 * Taking tests (ticket #4). A student starts an attempt (the questions are frozen into a snapshot),
 * answers, and submits once; the server grades it and records the test events.
 * Correct answers never leave the server: attempts are sent through toView().
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Answers, GradedQuestion, QuestionContent } from "../../shared/questions.ts";
import { gradeAttempt, prepareForAttempt, toView } from "../../shared/questions.ts";
import {
	type AttemptResponse,
	type AttemptSummary,
	DEFAULT_PASS_PERCENT,
	type StartAttemptResponse,
	type StudentAttempt,
	type StudentTestResponse,
} from "../../shared/tests.ts";
import { studentReadableItem } from "../access.ts";
import { recordEvent } from "../events.ts";
import { conflict, HttpError, notFound, readJson } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import { QUESTION_SCHEMAS } from "../questions.ts";
import type { AppEnv } from "../types.ts";
import { parseQuestion } from "./teacher-tests.ts";

/** What an attempt freezes when it starts. Stored as JSON in attempts.snapshot. */
interface Snapshot {
	passPercent: number;
	questions: Array<
		QuestionContent & { id: string; prompt: string; explanation: string; points: number }
	>;
}

interface AttemptRow {
	id: string;
	item_id: string;
	attempt_number: number;
	snapshot: string;
	max_score: number;
	answers: string | null;
	results: string | null;
	score: number | null;
	passed: number | null;
	started_at: string;
	submitted_at: string | null;
	title: string;
	course_id: string;
}

const submitBody = z.object({ answers: z.record(z.string(), z.unknown()) });

const ALREADY_SUBMITTED = "Эта попытка уже отправлена на проверку. Начните новую.";

/** A published test in a course assigned to the student's group, or 404. */
async function readableTest(db: D1Database, studentId: string, itemId: string) {
	const item = await studentReadableItem(db, studentId, itemId);
	if (!item || item.kind !== "test") throw notFound("Тест не найден");
	return item;
}

/** The student's own attempt at a test they can still see, or 404. */
async function ownAttempt(db: D1Database, studentId: string, attemptId: string) {
	const row = await db
		.prepare(
			`SELECT a.*, i.title, m.course_id FROM attempts a
			 JOIN items i ON i.id = a.item_id JOIN modules m ON m.id = i.module_id
			 WHERE a.id = ? AND a.student_id = ?`,
		)
		.bind(attemptId, studentId)
		.first<AttemptRow>();
	if (!row || !(await studentReadableItem(db, studentId, row.item_id))) {
		throw notFound("Попытка не найдена");
	}
	return row;
}

function toSummary(row: {
	id: string;
	attempt_number: number;
	started_at: string;
	submitted_at: string | null;
	score: number | null;
	max_score: number;
	passed: number | null;
}): AttemptSummary {
	return {
		id: row.id,
		attemptNumber: row.attempt_number,
		startedAt: row.started_at,
		submittedAt: row.submitted_at,
		score: row.score,
		maxScore: row.max_score,
		passed: row.passed === null ? null : row.passed === 1,
	};
}

function toStudentAttempt(row: AttemptRow): StudentAttempt {
	const snapshot = JSON.parse(row.snapshot) as Snapshot;
	const answers = (row.answers ? JSON.parse(row.answers) : {}) as Answers;
	const graded = row.results ? (JSON.parse(row.results) as GradedQuestion[]) : null;
	return {
		id: row.id,
		testId: row.item_id,
		courseId: row.course_id,
		title: row.title,
		attemptNumber: row.attempt_number,
		passPercent: snapshot.passPercent,
		maxScore: row.max_score,
		startedAt: row.started_at,
		submittedAt: row.submitted_at,
		// Only the student's view of each question: no correct answer, no explanation.
		questions: snapshot.questions.map((q) => ({
			id: q.id,
			prompt: q.prompt,
			points: q.points,
			...toView(q),
		})),
		result:
			graded && row.score !== null
				? {
						score: row.score,
						maxScore: row.max_score,
						passed: row.passed === 1,
						correctCount: graded.filter((q) => q.correct).length,
						questions: graded.map((q) => ({ ...q, answer: answers[q.questionId] ?? null })),
					}
				: null,
	};
}

/**
 * Records "submitted" and "graded" for a graded attempt. Idempotent, so it is safe to repeat when a
 * retry finds the attempt already submitted (e.g. the first request stopped after the UPDATE).
 */
async function recordGraded(db: D1Database, studentId: string, row: AttemptRow): Promise<void> {
	if (row.submitted_at === null || row.results === null || row.score === null) return;
	const graded = JSON.parse(row.results) as GradedQuestion[];
	const attempt = { attemptId: row.id, attemptNumber: row.attempt_number };
	const createdAt = row.submitted_at;
	await recordEvent(
		db,
		{
			type: "test_submitted",
			actorId: studentId,
			itemId: row.item_id,
			payload: attempt,
			idempotencyKey: `test_submitted:${row.id}`,
		},
		{ createdAt },
	);
	await recordEvent(
		db,
		{
			type: "test_graded",
			actorId: studentId,
			itemId: row.item_id,
			payload: {
				...attempt,
				score: row.score,
				maxScore: row.max_score,
				passed: row.passed === 1,
				questions: graded.map(({ questionId, pointsEarned, maxPoints }) => ({
					questionId,
					pointsEarned,
					maxPoints,
				})),
			},
			idempotencyKey: `test_graded:${row.id}`,
		},
		{ createdAt },
	);
}

/** Checks each answer against its question's type; unknown questions and bad shapes are a 400. */
function parseAnswers(snapshot: Snapshot, raw: Record<string, unknown>): Answers {
	const answers: Answers = {};
	for (const [questionId, value] of Object.entries(raw)) {
		if (value === null || value === undefined) continue;
		const question = snapshot.questions.find((q) => q.id === questionId);
		if (!question) throw new HttpError(400, "bad_request", "Ответ на вопрос, которого нет в тесте");
		const parsed = QUESTION_SCHEMAS[question.type].answer.safeParse(value);
		if (!parsed.success) throw new HttpError(400, "bad_request", "Некорректный ответ на вопрос");
		answers[questionId] = parsed.data;
	}
	return answers;
}

export const studentTestRoutes = new Hono<AppEnv>()
	.use(requireRole("student"))
	.get("/tests/:itemId", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const item = await readableTest(db, user.id, itemId);
		const [test, attempts] = await db.batch([
			db
				.prepare(
					`SELECT i.title, COALESCE(t.pass_percent, ?2) AS pass_percent,
						(SELECT count(*) FROM test_questions tq WHERE tq.item_id = i.id) AS question_count,
						(SELECT COALESCE(SUM(points), 0) FROM test_questions tq WHERE tq.item_id = i.id)
							AS max_score
					 FROM items i LEFT JOIN tests t ON t.item_id = i.id WHERE i.id = ?1`,
				)
				.bind(itemId, DEFAULT_PASS_PERCENT),
			db
				.prepare(
					`SELECT id, attempt_number, started_at, submitted_at, score, max_score, passed
					 FROM attempts WHERE item_id = ? AND student_id = ? ORDER BY attempt_number`,
				)
				.bind(itemId, user.id),
		]);
		const row = test?.results[0] as
			| { title: string; pass_percent: number; question_count: number; max_score: number }
			| undefined;
		if (!row) throw notFound("Тест не найден");
		const summaries = ((attempts?.results ?? []) as Parameters<typeof toSummary>[0][]).map(
			toSummary,
		);
		// The best submitted attempt counts. Compare shares: the test may have changed in between.
		let best: AttemptSummary | null = null;
		for (const attempt of summaries) {
			if (attempt.score === null) continue;
			if (!best || attempt.score * best.maxScore > best.score! * attempt.maxScore) best = attempt;
		}
		return c.json<StudentTestResponse>({
			test: {
				id: itemId,
				courseId: item.courseId,
				title: row.title,
				questionCount: row.question_count,
				maxScore: row.max_score,
				passPercent: row.pass_percent,
			},
			attempts: summaries,
			best,
		});
	})
	/** Starts an attempt, or returns the one already in progress. */
	.post("/tests/:itemId/attempts", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		await readableTest(db, user.id, itemId);
		const openAttempt = db
			.prepare(
				`SELECT id, attempt_number FROM attempts
				 WHERE item_id = ? AND student_id = ? AND submitted_at IS NULL`,
			)
			.bind(itemId, user.id);
		let open = await openAttempt.first<{ id: string; attempt_number: number }>();
		let status: 200 | 201 = 200;
		if (!open) {
			const [settings, questions] = await db.batch([
				db.prepare("SELECT pass_percent FROM tests WHERE item_id = ?").bind(itemId),
				db
					.prepare(
						`SELECT q.id, q.type, q.prompt, q.data, q.explanation, tq.points
						 FROM test_questions tq JOIN questions q ON q.id = tq.question_id
						 WHERE tq.item_id = ? ORDER BY tq.position`,
					)
					.bind(itemId),
			]);
			const rows = (questions?.results ?? []) as Array<
				Parameters<typeof parseQuestion>[0] & { points: number }
			>;
			if (rows.length === 0) throw conflict("В тесте пока нет вопросов.");
			const snapshot: Snapshot = {
				passPercent:
					(settings?.results[0] as { pass_percent: number } | undefined)?.pass_percent ??
					DEFAULT_PASS_PERCENT,
				// Per-attempt preparation (e.g. matching shuffles its right column) is frozen here.
				questions: rows.map((row) =>
					prepareForAttempt({ ...parseQuestion(row), points: row.points }),
				),
			};
			const maxScore = snapshot.questions.reduce((sum, q) => sum + q.points, 0);
			// The partial unique index allows one open attempt: a concurrent start just loses the race.
			await db
				.prepare(
					`INSERT INTO attempts (id, item_id, student_id, attempt_number, snapshot, max_score)
					 VALUES (?1, ?2, ?3,
						(SELECT COALESCE(MAX(attempt_number), 0) + 1 FROM attempts
						 WHERE item_id = ?2 AND student_id = ?3),
						?4, ?5)
					 ON CONFLICT DO NOTHING`,
				)
				.bind(crypto.randomUUID(), itemId, user.id, JSON.stringify(snapshot), maxScore)
				.run();
			open = await openAttempt.first<{ id: string; attempt_number: number }>();
			if (!open) throw new Error("attempt was not created");
			status = 201;
		}
		await recordEvent(db, {
			type: "test_started",
			actorId: user.id,
			itemId,
			payload: { attemptId: open.id, attemptNumber: open.attempt_number },
			idempotencyKey: `test_started:${open.id}`,
		});
		return c.json<StartAttemptResponse>({ attemptId: open.id }, status);
	})
	.get("/attempts/:attemptId", async (c) => {
		const row = await ownAttempt(c.env.DB, currentUser(c).id, c.req.param("attemptId"));
		return c.json<AttemptResponse>({ attempt: toStudentAttempt(row) });
	})
	/** Grades the attempt. Each attempt is graded once; submitting it again is a 409. */
	.post("/attempts/:attemptId/submit", async (c) => {
		const user = currentUser(c);
		const attemptId = c.req.param("attemptId");
		const db = c.env.DB;
		const row = await ownAttempt(db, user.id, attemptId);
		const body = await readJson(c, submitBody);
		if (row.submitted_at !== null) {
			await recordGraded(db, user.id, row);
			throw conflict(ALREADY_SUBMITTED);
		}
		const snapshot = JSON.parse(row.snapshot) as Snapshot;
		const answers = parseAnswers(snapshot, body.answers);
		const grade = gradeAttempt(snapshot.questions, answers, snapshot.passPercent);
		const submittedAt = new Date().toISOString();
		const update = await db
			.prepare(
				`UPDATE attempts SET answers = ?, results = ?, score = ?, passed = ?, submitted_at = ?
				 WHERE id = ? AND submitted_at IS NULL`,
			)
			.bind(
				JSON.stringify(answers),
				JSON.stringify(grade.questions),
				grade.score,
				Number(grade.passed),
				submittedAt,
				attemptId,
			)
			.run();
		const graded = await ownAttempt(db, user.id, attemptId);
		await recordGraded(db, user.id, graded);
		// Lost a race with a parallel submit of the same attempt: that one counts.
		if (update.meta.changes === 0) throw conflict(ALREADY_SUBMITTED);
		return c.json<AttemptResponse>({ attempt: toStudentAttempt(graded) });
	});
