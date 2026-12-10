/**
 * Taking tests (tickets #4–#6). A student starts an attempt (the questions are frozen into a
 * snapshot, and the time limit starts; the test's deadline applies as it currently is), answers, and
 * submits once;
 * the server grades it and records the test events. Correct answers leave the server only with the
 * detailed review, after grading.
 */
import { Hono } from "hono";
import { z } from "zod";
import { judge, type TrialRunResponse, trialResult } from "../../shared/code.ts";
import type { AnswerMap, Answers, GradedQuestion } from "../../shared/questions.ts";
import { gradeAttempt, prepareForAttempt, reviewData, toView } from "../../shared/questions.ts";
import {
	type AttemptResponse,
	type AttemptSummary,
	DEFAULT_PASS_PERCENT,
	type StartAttemptResponse,
	type StudentAttempt,
	type StudentTestResponse,
	SUBMIT_GRACE_SECONDS,
	type TestQuestion,
	type TestSettings,
} from "../../shared/tests.ts";
import { studentReadableItem } from "../access.ts";
import { recordEvent } from "../events.ts";
import { gamification } from "../gamification.ts";
import { conflict, forbidden, HttpError, notFound, readJson } from "../http.ts";
import { type JudgeTarget, judgeTarget, runCode, runnerInputs, withRunLock } from "../judge.ts";
import { currentUser, requireRole } from "../middleware.ts";
import { codeParts, QUESTION_SCHEMAS } from "../questions.ts";
import {
	NO_SETTINGS,
	parseQuestion,
	SETTINGS_COLUMNS,
	type SettingsRow,
	toSettings,
} from "../tests.ts";
import type { AppEnv } from "../types.ts";

/** What an attempt freezes when it starts. Stored as JSON in attempts.snapshot. */
interface Snapshot {
	passPercent: number;
	questions: TestQuestion[];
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
	/** The end by the time limit, fixed at start (null: no limit). */
	ends_at: string | null;
	expired: number;
	/** The test's current deadline: moving it also moves open attempts' end. */
	deadline: string | null;
	title: string;
	course_id: string;
	/** The test's current setting: the detailed review can be switched on after the fact. */
	show_review: number;
}

const submitBody = z.object({ answers: z.record(z.string(), z.unknown()) });

const runBody = z.object({
	questionId: z.string().min(1).max(100),
	language: codeParts.language,
	source: codeParts.source,
});

const LANGUAGE_NOT_ALLOWED = "Этот язык не разрешён в задаче";

const ALREADY_SUBMITTED = "Эта попытка уже отправлена на проверку. Начните новую.";
const TIME_IS_UP = "Время на попытку вышло, поэтому ответы не приняты.";

/** A published test in a course assigned to the student's group, or 404. */
async function readableTest(db: D1Database, studentId: string, itemId: string) {
	const item = await studentReadableItem(db, studentId, itemId);
	if (!item || item.kind !== "test") throw notFound("Тест не найден");
	return item;
}

const ATTEMPT_SELECT = `SELECT a.*, i.title, m.course_id, COALESCE(t.show_review, 0) AS show_review,
		t.deadline
	FROM attempts a JOIN items i ON i.id = a.item_id JOIN modules m ON m.id = i.module_id
	LEFT JOIN tests t ON t.item_id = a.item_id`;

/** The student's own attempt at a test they can still see, or 404. */
async function ownAttempt(db: D1Database, studentId: string, attemptId: string) {
	const row = await db
		.prepare(`${ATTEMPT_SELECT} WHERE a.id = ? AND a.student_id = ?`)
		.bind(attemptId, studentId)
		.first<AttemptRow>();
	if (!row || !(await studentReadableItem(db, studentId, row.item_id))) {
		throw notFound("Попытка не найдена");
	}
	return row;
}

type AttemptTimes = Pick<AttemptRow, "ends_at" | "deadline" | "started_at" | "submitted_at">;

/** When the attempt ends: at its time limit or the test's deadline, whichever is first; or never. */
function endOf(row: AttemptTimes): string | null {
	const ends = [row.ends_at, row.deadline].flatMap((t) => (t === null ? [] : [Date.parse(t)]));
	return ends.length === 0 ? null : new Date(Math.min(...ends)).toISOString();
}

/** Open, and past its end plus the grace period: answers can no longer be accepted. */
function overdue(row: AttemptTimes, now: number): boolean {
	const end = endOf(row);
	return (
		row.submitted_at === null && end !== null && now > Date.parse(end) + SUBMIT_GRACE_SECONDS * 1000
	);
}

/**
 * Closes an overdue attempt as expired, without answers, at its end time (or at its start, when
 * the teacher moved the deadline to before it).
 */
function expire(db: D1Database, studentId: string, row: AttemptRow) {
	const closedAt = Math.max(Date.parse(endOf(row)!), Date.parse(row.started_at));
	return finish(
		db,
		studentId,
		row,
		{},
		{
			submittedAt: new Date(closedAt).toISOString(),
			expired: true,
		},
	);
}

/** Why a new attempt can't start now, or null. */
function startBlocker(settings: TestSettings, attemptsUsed: number, now: number): string | null {
	if (settings.deadline !== null && now >= Date.parse(settings.deadline)) {
		return "Срок сдачи теста прошёл.";
	}
	if (settings.maxAttempts !== null && attemptsUsed >= settings.maxAttempts) {
		return "Попытки закончились.";
	}
	return null;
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

function toStudentAttempt(row: AttemptRow, now: number): StudentAttempt {
	const snapshot = JSON.parse(row.snapshot) as Snapshot;
	const answers = (row.answers ? JSON.parse(row.answers) : {}) as Answers;
	const graded = row.results ? (JSON.parse(row.results) as GradedQuestion[]) : null;
	const byId = new Map(snapshot.questions.map((q) => [q.id, q]));
	const review = row.show_review === 1;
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
		endsAt: endOf(row),
		serverNow: new Date(now).toISOString(),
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
						expired: row.expired === 1,
						questions: graded.map((q) => {
							const question = byId.get(q.questionId);
							return {
								...q,
								answer: answers[q.questionId] ?? null,
								// The answer key goes out only after grading, and only if the teacher allows it.
								// Programming questions keep their hidden tests hidden even here.
								solution:
									review && question
										? ({
												type: question.type,
												data: reviewData(question),
												explanation: question.explanation,
											} as StudentAttemptSolution)
										: null,
							};
						}),
					}
				: null,
	};
}

type StudentAttemptSolution = NonNullable<
	NonNullable<StudentAttempt["result"]>["questions"][number]["solution"]
>;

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

/**
 * Grades and closes an open attempt, then records its events. The UPDATE matches only while the
 * attempt is open, so it happens once; returns false when another request closed it first.
 */
async function finish(
	db: D1Database,
	studentId: string,
	row: AttemptRow,
	answers: Answers,
	options: { submittedAt: string; expired: boolean },
): Promise<{ closed: boolean; row: AttemptRow }> {
	const snapshot = JSON.parse(row.snapshot) as Snapshot;
	const grade = gradeAttempt(snapshot.questions, answers, snapshot.passPercent);
	const update = await db
		.prepare(
			`UPDATE attempts SET answers = ?, results = ?, score = ?, passed = ?, submitted_at = ?, expired = ?
			 WHERE id = ? AND submitted_at IS NULL`,
		)
		.bind(
			JSON.stringify(answers),
			JSON.stringify(grade.questions),
			grade.score,
			Number(grade.passed),
			options.submittedAt,
			Number(options.expired),
			row.id,
		)
		.run();
	const graded = await ownAttempt(db, studentId, row.id);
	await recordGraded(db, studentId, graded);
	return { closed: update.meta.changes > 0, row: graded };
}

/**
 * Closes the student's open attempts at this test whose time ran out without answers (the page
 * was closed): graded as empty at their end time, so a new attempt can start.
 */
async function closeOverdue(db: D1Database, studentId: string, itemId: string, now: number) {
	const { results } = await db
		.prepare(
			`${ATTEMPT_SELECT} WHERE a.item_id = ? AND a.student_id = ?
			 AND a.submitted_at IS NULL AND (a.ends_at IS NOT NULL OR t.deadline IS NOT NULL)`,
		)
		.bind(itemId, studentId)
		.all<AttemptRow>();
	for (const row of results) {
		if (overdue(row, now)) await expire(db, studentId, row);
	}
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
		if (
			question.type === "code" &&
			!question.data.languages.includes((parsed.data as AnswerMap["code"]).language)
		) {
			throw new HttpError(400, "bad_request", LANGUAGE_NOT_ALLOWED);
		}
		answers[questionId] = parsed.data;
	}
	return answers;
}

/**
 * Runs each submitted program on all of its question's tests and adds the judgement to the
 * answer, so grading stays a pure function of the answers. Throws a 503 when the runner fails
 * (see the submit route for what happens then).
 */
async function judgePrograms(target: JudgeTarget, snapshot: Snapshot, answers: Answers) {
	const judged: Answers = { ...answers };
	await Promise.all(
		snapshot.questions.map(async (question) => {
			if (question.type !== "code") return;
			const answer = answers[question.id] as AnswerMap["code"] | undefined;
			if (!answer || answer.source.trim() === "") return;
			const response = await runCode(target, {
				language: answer.language,
				source: answer.source,
				inputs: runnerInputs(question.data.tests),
				timeLimitMs: question.data.timeLimitMs,
				memoryLimitMb: question.data.memoryLimitMb,
			});
			judged[question.id] = { ...answer, judgement: judge(question.data.tests, response) };
		}),
	);
	return judged;
}

export const studentTestRoutes = new Hono<AppEnv>()
	.use(requireRole("student"))
	.get("/tests/:itemId", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const now = Date.now();
		const item = await readableTest(db, user.id, itemId);
		await closeOverdue(db, user.id, itemId, now);
		const [test, attempts] = await db.batch([
			db
				.prepare(
					`SELECT i.title, COALESCE(t.pass_percent, ?2) AS pass_percent,
						${SETTINGS_COLUMNS},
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
			| ({
					title: string;
					pass_percent: number;
					question_count: number;
					max_score: number;
			  } & SettingsRow)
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
		const settings = toSettings(row);
		const open = summaries.some((attempt) => attempt.submittedAt === null);
		return c.json<StudentTestResponse>({
			test: {
				id: itemId,
				courseId: item.courseId,
				title: row.title,
				questionCount: row.question_count,
				maxScore: row.max_score,
				passPercent: row.pass_percent,
				...settings,
			},
			// An open attempt can always be continued; otherwise the limits decide.
			blocked: open ? null : startBlocker(settings, summaries.length, now),
			attempts: summaries,
			best,
		});
	})
	/** Starts an attempt, or returns the one already in progress. Refused past the limits. */
	.post("/tests/:itemId/attempts", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const now = Date.now();
		await readableTest(db, user.id, itemId);
		await closeOverdue(db, user.id, itemId, now);
		const openAttempt = db
			.prepare(
				`SELECT id, attempt_number FROM attempts
				 WHERE item_id = ? AND student_id = ? AND submitted_at IS NULL`,
			)
			.bind(itemId, user.id);
		let open = await openAttempt.first<{ id: string; attempt_number: number }>();
		let status: 200 | 201 = 200;
		if (!open) {
			const [settingsRow, questions, used] = await db.batch([
				db
					.prepare(`SELECT t.pass_percent, ${SETTINGS_COLUMNS} FROM tests t WHERE t.item_id = ?`)
					.bind(itemId),
				db
					.prepare(
						`SELECT q.id, q.type, q.prompt, q.data, q.explanation, tq.points
						 FROM test_questions tq JOIN questions q ON q.id = tq.question_id
						 WHERE tq.item_id = ? ORDER BY tq.position`,
					)
					.bind(itemId),
				db
					.prepare("SELECT count(*) AS n FROM attempts WHERE item_id = ? AND student_id = ?")
					.bind(itemId, user.id),
			]);
			const stored = settingsRow?.results[0] as
				| (SettingsRow & { pass_percent: number })
				| undefined;
			const settings = toSettings(stored ?? NO_SETTINGS);
			const attemptsUsed = (used?.results[0] as { n: number } | undefined)?.n ?? 0;
			const blocker = startBlocker(settings, attemptsUsed, now);
			if (blocker) throw forbidden(blocker);
			const rows = (questions?.results ?? []) as Array<
				Parameters<typeof parseQuestion>[0] & { points: number }
			>;
			if (rows.length === 0) throw conflict("В тесте пока нет вопросов.");
			const snapshot: Snapshot = {
				passPercent: stored?.pass_percent ?? DEFAULT_PASS_PERCENT,
				// Per-attempt preparation (e.g. matching shuffles its right column) is frozen here.
				questions: rows.map((row) =>
					prepareForAttempt({ ...parseQuestion(row), points: row.points }),
				),
			};
			const maxScore = snapshot.questions.reduce((sum, q) => sum + q.points, 0);
			// The time limit is fixed now; the deadline is read live (see endOf).
			const endsAt =
				settings.timeLimitMinutes === null
					? null
					: new Date(now + settings.timeLimitMinutes * 60_000).toISOString();
			// The partial unique index allows one open attempt: a concurrent start just loses the race.
			await db
				.prepare(
					`INSERT INTO attempts
						(id, item_id, student_id, attempt_number, snapshot, max_score, started_at, ends_at)
					 VALUES (?1, ?2, ?3,
						(SELECT COALESCE(MAX(attempt_number), 0) + 1 FROM attempts
						 WHERE item_id = ?2 AND student_id = ?3),
						?4, ?5, ?6, ?7)
					 ON CONFLICT DO NOTHING`,
				)
				.bind(
					crypto.randomUUID(),
					itemId,
					user.id,
					JSON.stringify(snapshot),
					maxScore,
					new Date(now).toISOString(),
					endsAt,
				)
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
		const user = currentUser(c);
		const now = Date.now();
		let row = await ownAttempt(c.env.DB, user.id, c.req.param("attemptId"));
		if (overdue(row, now)) row = (await expire(c.env.DB, user.id, row)).row;
		return c.json<AttemptResponse>({ attempt: toStudentAttempt(row, now) });
	})
	/**
	 * Grades the attempt. Each attempt is graded once; submitting it again is a 409. Answers that
	 * arrive after the attempt's end plus SUBMIT_GRACE_SECONDS are refused (409), and the attempt
	 * is closed as expired.
	 */
	.post("/attempts/:attemptId/submit", async (c) => {
		const user = currentUser(c);
		const attemptId = c.req.param("attemptId");
		const db = c.env.DB;
		const now = Date.now();
		const row = await ownAttempt(db, user.id, attemptId);
		const body = await readJson(c, submitBody);
		if (row.submitted_at !== null) {
			await recordGraded(db, user.id, row);
			throw conflict(ALREADY_SUBMITTED);
		}
		if (overdue(row, now)) {
			await expire(db, user.id, row);
			throw conflict(TIME_IS_UP);
		}
		const snapshot = JSON.parse(row.snapshot) as Snapshot;
		const parsed = parseAnswers(snapshot, body.answers);
		const end = endOf(row);
		const lastChance = end !== null && now >= Date.parse(end) - SUBMIT_GRACE_SECONDS * 1000;
		const answers = await judgePrograms(judgeTarget(c), snapshot, parsed).catch(
			(error: unknown) => {
				// The runner is down. With time left the student tries again (503). At the end of the
				// attempt there is no "again", and the other answers must not be lost with it: the
				// programs stay unjudged (0 points, «Программа не проверялась»).
				if (lastChance && error instanceof HttpError && error.status === 503) return parsed;
				throw error;
			},
		);
		const { closed, row: graded } = await finish(db, user.id, row, answers, {
			submittedAt: new Date(now).toISOString(),
			expired: false,
		});
		// Lost a race with a parallel submit of the same attempt: that one counts.
		if (!closed) throw conflict(ALREADY_SUBMITTED);
		// Points and achievements are granted when they are earned, not at the next cabinet visit.
		await gamification(db, user.id);
		return c.json<AttemptResponse>({ attempt: toStudentAttempt(graded, now) });
	})
	/**
	 * Runs a program on its question's examples, during an open attempt. It changes nothing: no
	 * points, no attempt used. One run per student at a time.
	 */
	.post("/attempts/:attemptId/run", async (c) => {
		const user = currentUser(c);
		const db = c.env.DB;
		const now = Date.now();
		const row = await ownAttempt(db, user.id, c.req.param("attemptId"));
		const body = await readJson(c, runBody);
		if (row.submitted_at !== null) throw conflict(ALREADY_SUBMITTED);
		if (overdue(row, now)) {
			await expire(db, user.id, row);
			throw conflict(TIME_IS_UP);
		}
		const snapshot = JSON.parse(row.snapshot) as Snapshot;
		const question = snapshot.questions.find((q) => q.id === body.questionId);
		if (!question || question.type !== "code") throw notFound("Задача не найдена");
		if (!question.data.languages.includes(body.language)) {
			throw new HttpError(400, "bad_request", LANGUAGE_NOT_ALLOWED);
		}
		const samples = question.data.tests.filter((test) => test.sample);
		if (samples.length === 0) {
			throw new HttpError(400, "bad_request", "В задаче нет примеров для запуска");
		}
		const response = await withRunLock(db, user.id, () =>
			runCode(judgeTarget(c), {
				language: body.language,
				source: body.source,
				inputs: runnerInputs(samples),
				timeLimitMs: question.data.timeLimitMs,
				memoryLimitMb: question.data.memoryLimitMb,
			}),
		);
		return c.json<TrialRunResponse>({ result: trialResult(samples, response) });
	});
