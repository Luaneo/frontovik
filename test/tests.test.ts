import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { StudentProgressResponse } from "../src/shared/analytics.ts";
import type { CreateCourseResponse, CreatedResponse } from "../src/shared/materials.ts";
import type {
	AttemptResponse,
	QuestionInput,
	QuestionBankResponse,
	StartAttemptResponse,
	StudentTestResponse,
	TestEditorResponse,
} from "../src/shared/tests.ts";
import { listEvents } from "../src/worker/events.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";

const GROUP = "grp_ivt101"; // taught by `teacher`, students student1 and student2

let teacher: string;
let otherTeacher: string;
let student: string; // student1
let classmate: string; // student2, same group
let admin: string;

beforeAll(async () => {
	teacher = await signInDemo("teacher");
	student = await signInDemo("student1");
	classmate = await signInDemo("student2");
	admin = await signInDemo("admin");
	const t2 = await createUser("tst_teacher2", "teacher");
	otherTeacher = await signIn(t2.login, t2.password);
});

async function json<T>(response: Response, status = 200): Promise<T> {
	expect(response.status, await response.clone().text()).toBe(status);
	return (await response.json()) as T;
}

function singleChoice(
	prompt: string,
	options: string[],
	correct: number,
	explanation = "",
): QuestionInput {
	const list = options.map((text, n) => ({ id: `o${n + 1}`, text }));
	return {
		type: "single_choice",
		prompt,
		explanation,
		data: { options: list, correctOptionId: list[correct]!.id },
	};
}

async function newCourse(): Promise<{ courseId: string; moduleId: string }> {
	const course = await json<CreateCourseResponse>(
		await apiRequest("/teacher/courses", {
			cookie: teacher,
			body: { title: "Курс с тестами", description: "" },
		}),
		201,
	);
	const courseId = course.course.id;
	const moduleId = (
		await json<CreatedResponse>(
			await apiRequest(`/teacher/courses/${courseId}/modules`, {
				cookie: teacher,
				body: { title: "Модуль" },
			}),
			201,
		)
	).id;
	return { courseId, moduleId };
}

async function newQuestion(courseId: string, input: QuestionInput): Promise<string> {
	const response = await apiRequest(`/teacher/courses/${courseId}/questions`, {
		cookie: teacher,
		body: input,
	});
	return (await json<CreatedResponse>(response, 201)).id;
}

async function newTest(moduleId: string, title = "Тест"): Promise<string> {
	const response = await apiRequest(`/teacher/modules/${moduleId}/tests`, {
		cookie: teacher,
		body: { title },
	});
	return (await json<CreatedResponse>(response, 201)).id;
}

function saveTest(
	itemId: string,
	body: {
		title?: string;
		published: boolean;
		passPercent?: number;
		questions: { questionId: string; points: number }[];
	},
	cookie = teacher,
) {
	return apiRequest(`/teacher/tests/${itemId}`, {
		method: "PUT",
		cookie,
		body: { title: "Тест", passPercent: 60, ...body },
	});
}

/**
 * A published test in a course assigned to student1's group. Question A (3 points, correct «Да»)
 * and question B (2 points, correct «4»), so A alone is exactly 60%.
 */
async function publishedTest() {
	const { courseId, moduleId } = await newCourse();
	const a = await newQuestion(
		courseId,
		singleChoice("Вопрос А", ["Нет", "Да"], 1, "Пояснение к вопросу А"),
	);
	const b = await newQuestion(courseId, singleChoice("Вопрос Б: 2 + 2?", ["3", "4", "5"], 1));
	const itemId = await newTest(moduleId);
	expect(
		(
			await saveTest(itemId, {
				published: true,
				questions: [
					{ questionId: a, points: 3 },
					{ questionId: b, points: 2 },
				],
			})
		).status,
	).toBe(204);
	const assigned = await apiRequest(`/teacher/courses/${courseId}/groups`, {
		method: "PUT",
		cookie: teacher,
		body: { groupIds: [GROUP] },
	});
	expect(assigned.status).toBe(204);
	return { courseId, moduleId, itemId, a, b };
}

async function start(itemId: string, cookie = student, status = 201): Promise<string> {
	const response = await apiRequest(`/student/tests/${itemId}/attempts`, {
		method: "POST",
		cookie,
	});
	return (await json<StartAttemptResponse>(response, status)).attemptId;
}

function submit(attemptId: string, answers: Record<string, unknown>, cookie = student) {
	return apiRequest(`/student/attempts/${attemptId}/submit`, { cookie, body: { answers } });
}

describe("question bank", () => {
	it("lets the owner add, list, edit and delete questions", async () => {
		const { courseId } = await newCourse();
		const id = await newQuestion(courseId, singleChoice("Сколько бит в байте?", ["4", "8"], 1));
		const bank = await json<QuestionBankResponse>(
			await apiRequest(`/teacher/courses/${courseId}/questions`, { cookie: teacher }),
		);
		expect(bank.questions).toEqual([
			{ id, usedIn: [], ...singleChoice("Сколько бит в байте?", ["4", "8"], 1) },
		]);

		const edited = singleChoice("Сколько бит в одном байте?", ["8", "16"], 0, "8 бит");
		const put = await apiRequest(`/teacher/questions/${id}`, {
			method: "PUT",
			cookie: teacher,
			body: edited,
		});
		expect(put.status).toBe(204);
		const after = await json<QuestionBankResponse>(
			await apiRequest(`/teacher/courses/${courseId}/questions`, { cookie: teacher }),
		);
		expect(after.questions[0]).toMatchObject({ id, ...edited });

		const del = await apiRequest(`/teacher/questions/${id}`, { method: "DELETE", cookie: teacher });
		expect(del.status).toBe(204);
	});

	it("rejects malformed questions with a readable message", async () => {
		const { courseId } = await newCourse();
		const post = (body: unknown) =>
			apiRequest(`/teacher/courses/${courseId}/questions`, { cookie: teacher, body });
		const noCorrect = {
			type: "single_choice",
			prompt: "Вопрос",
			explanation: "",
			data: {
				options: [
					{ id: "a", text: "A" },
					{ id: "b", text: "B" },
				],
				correctOptionId: "c",
			},
		};
		const response = await post(noCorrect);
		expect(response.status).toBe(400);
		expect(((await response.json()) as { error: { message: string } }).error.message).toBe(
			"Отметьте правильный вариант ответа",
		);
		const duplicate = {
			...noCorrect,
			data: {
				options: [
					{ id: "a", text: "A" },
					{ id: "a", text: "B" },
				],
				correctOptionId: "a",
			},
		};
		expect((await post(duplicate)).status).toBe(400);
		expect(
			(
				await post({
					...noCorrect,
					data: { options: [{ id: "a", text: "A" }], correctOptionId: "a" },
				})
			).status,
		).toBe(400);
		expect((await post({ ...singleChoice("", ["1", "2"], 0) })).status).toBe(400);
		expect((await post({ ...singleChoice("Тип?", ["1", "2"], 0), type: "essay" })).status).toBe(
			400,
		);
	});

	it("is the owner's only: other teachers get 404, other roles 403", async () => {
		const { courseId, moduleId } = await newCourse();
		const questionId = await newQuestion(courseId, singleChoice("Чужой?", ["Да", "Нет"], 0));
		const itemId = await newTest(moduleId);
		const body = singleChoice("Взлом", ["1", "2"], 0);
		const calls: [string, string, unknown?][] = [
			["GET", `/teacher/courses/${courseId}/questions`],
			["POST", `/teacher/courses/${courseId}/questions`, body],
			["PUT", `/teacher/questions/${questionId}`, body],
			["DELETE", `/teacher/questions/${questionId}`],
			["POST", `/teacher/modules/${moduleId}/tests`, { title: "Чужой тест" }],
			["GET", `/teacher/tests/${itemId}`],
			[
				"PUT",
				`/teacher/tests/${itemId}`,
				{ title: "Т", published: false, passPercent: 60, questions: [] },
			],
		];
		for (const [method, path, payload] of calls) {
			const call = (cookie?: string) => apiRequest(path, { method, cookie, body: payload });
			expect((await call(otherTeacher)).status, `${method} ${path}`).toBe(404);
			expect((await call(student)).status, `${method} ${path}`).toBe(403);
			expect((await call(admin)).status, `${method} ${path}`).toBe(403);
			expect((await call()).status, `${method} ${path}`).toBe(401);
		}
	});
});

describe("test builder", () => {
	it("saves questions in order with points, and reuses a question across tests", async () => {
		const { courseId, moduleId } = await newCourse();
		const q1 = await newQuestion(courseId, singleChoice("Первый", ["1", "2"], 0));
		const q2 = await newQuestion(courseId, singleChoice("Второй", ["1", "2"], 1));
		const first = await newTest(moduleId, "Первый тест");
		const second = await newTest(moduleId, "Второй тест");

		const draft = await json<TestEditorResponse>(
			await apiRequest(`/teacher/tests/${first}`, { cookie: teacher }),
		);
		expect(draft.test).toEqual({
			id: first,
			courseId,
			moduleId,
			title: "Первый тест",
			published: false,
			passPercent: 60,
			questions: [],
		});

		const questions = [
			{ questionId: q2, points: 5 },
			{ questionId: q1, points: 1 },
		];
		expect(
			(await saveTest(first, { title: "Итоговый", published: true, passPercent: 75, questions }))
				.status,
		).toBe(204);
		expect(
			(await saveTest(second, { published: false, questions: [{ questionId: q1, points: 2 }] }))
				.status,
		).toBe(204);
		const saved = await json<TestEditorResponse>(
			await apiRequest(`/teacher/tests/${first}`, { cookie: teacher }),
		);
		expect(saved.test).toMatchObject({
			title: "Итоговый",
			published: true,
			passPercent: 75,
			questions,
		});

		const bank = await json<QuestionBankResponse>(
			await apiRequest(`/teacher/courses/${courseId}/questions`, { cookie: teacher }),
		);
		const usedIn = Object.fromEntries(bank.questions.map((q) => [q.id, q.usedIn]));
		expect(usedIn[q1]).toEqual([
			{ itemId: first, title: "Итоговый" },
			{ itemId: second, title: "Тест" },
		]);
		expect(usedIn[q2]).toEqual([{ itemId: first, title: "Итоговый" }]);

		// A question in a test can't be deleted until it's taken out of every test.
		const blocked = await apiRequest(`/teacher/questions/${q1}`, {
			method: "DELETE",
			cookie: teacher,
		});
		expect(blocked.status).toBe(409);
		await saveTest(second, { published: false, questions: [] });
		await saveTest(first, { published: true, questions: [{ questionId: q2, points: 5 }] });
		expect(
			(await apiRequest(`/teacher/questions/${q1}`, { method: "DELETE", cookie: teacher })).status,
		).toBe(204);
	});

	it("rejects empty published tests, duplicates and other courses' questions", async () => {
		const { courseId, moduleId } = await newCourse();
		const other = await newCourse();
		const mine = await newQuestion(courseId, singleChoice("Мой", ["1", "2"], 0));
		const foreign = await newQuestion(other.courseId, singleChoice("Не отсюда", ["1", "2"], 0));
		const itemId = await newTest(moduleId);

		const empty = await saveTest(itemId, { published: true, questions: [] });
		expect(empty.status).toBe(400);
		const publish = await apiRequest(`/teacher/items/${itemId}`, {
			method: "PATCH",
			cookie: teacher,
			body: { published: true },
		});
		expect(publish.status).toBe(400);
		const twice = await saveTest(itemId, {
			published: false,
			questions: [
				{ questionId: mine, points: 1 },
				{ questionId: mine, points: 1 },
			],
		});
		expect(twice.status).toBe(400);
		const zero = await saveTest(itemId, {
			published: false,
			questions: [{ questionId: mine, points: 0 }],
		});
		expect(zero.status).toBe(400);
		const stranger = await saveTest(itemId, {
			published: false,
			questions: [{ questionId: foreign, points: 1 }],
		});
		expect(stranger.status).toBe(404);

		expect(
			(await saveTest(itemId, { published: false, questions: [{ questionId: mine, points: 1 }] }))
				.status,
		).toBe(204);
		const patched = await apiRequest(`/teacher/items/${itemId}`, {
			method: "PATCH",
			cookie: teacher,
			body: { published: true },
		});
		expect(patched.status).toBe(204);
	});
});

describe("taking a test", () => {
	it("never sends correct answers or explanations before grading", async () => {
		const { itemId, a, b } = await publishedTest();
		const intro = await apiRequest(`/student/tests/${itemId}`, { cookie: student });
		const attemptId = await start(itemId);
		const attempt = await apiRequest(`/student/attempts/${attemptId}`, { cookie: student });
		for (const response of [intro, attempt]) {
			const text = await response.text();
			expect(response.status).toBe(200);
			expect(text).not.toContain("correctOptionId");
			expect(text).not.toContain("explanation");
			expect(text).not.toContain("Пояснение к вопросу А");
		}
		const { attempt: body } = (await (
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student })
		).json()) as AttemptResponse;
		expect(body.questions).toEqual([
			{
				id: a,
				type: "single_choice",
				prompt: "Вопрос А",
				points: 3,
				view: {
					options: [
						{ id: "o1", text: "Нет" },
						{ id: "o2", text: "Да" },
					],
				},
			},
			{
				id: b,
				type: "single_choice",
				prompt: "Вопрос Б: 2 + 2?",
				points: 2,
				view: {
					options: [
						{ id: "o1", text: "3" },
						{ id: "o2", text: "4" },
						{ id: "o3", text: "5" },
					],
				},
			},
		]);
		expect(body.result).toBeNull();
		expect(body.maxScore).toBe(5);

		// Even after grading, correct answers stay on the server (the detailed review is #6).
		const graded = await submit(attemptId, { [a]: "o1" });
		const text = await graded.text();
		expect(graded.status).toBe(200);
		expect(text).not.toContain("correctOptionId");
		expect(text).not.toContain("explanation");
	});

	it("grades on the server, records the events once and rejects a second submit", async () => {
		const { itemId, a, b } = await publishedTest();
		const attemptId = await start(itemId);
		// Starting again while it's open returns the same attempt.
		expect(await start(itemId, student, 200)).toBe(attemptId);

		const { attempt } = await json<AttemptResponse>(
			await submit(attemptId, { [a]: "o2", [b]: "o2" }),
		);
		expect(attempt.result).toEqual({
			score: 5,
			maxScore: 5,
			passed: true,
			correctCount: 2,
			questions: [
				{ questionId: a, pointsEarned: 3, maxPoints: 3, correct: true, answer: "o2" },
				{ questionId: b, pointsEarned: 2, maxPoints: 2, correct: true, answer: "o2" },
			],
		});
		const again = await submit(attemptId, { [a]: "o1" });
		expect(again.status).toBe(409);

		const user = "usr_student1";
		const events = await listEvents(env.DB, { actorId: user, itemId, limit: -1 });
		expect(events.map((e) => e.type).sort()).toEqual([
			"test_graded",
			"test_started",
			"test_submitted",
		]);
		const graded = events.find((e) => e.type === "test_graded");
		expect(graded?.payload).toEqual({
			attemptId,
			attemptNumber: 1,
			score: 5,
			maxScore: 5,
			passed: true,
			questions: [
				{ questionId: a, pointsEarned: 3, maxPoints: 3 },
				{ questionId: b, pointsEarned: 2, maxPoints: 2 },
			],
		});
		expect(events.find((e) => e.type === "test_started")?.payload).toEqual({
			attemptId,
			attemptNumber: 1,
		});

		// The plan counts the test as passed.
		const progress = await json<StudentProgressResponse>(
			await apiRequest(`/student/courses/${graded?.courseId}/progress`, { cookie: student }),
		);
		const item = progress.progress.modules.flatMap((m) => m.items).find((i) => i.id === itemId);
		expect(item?.done).toBe(true);
	});

	it("keeps the snapshot from the start, whatever the teacher edits later", async () => {
		const { itemId, a, b } = await publishedTest();
		const attemptId = await start(itemId);
		// The teacher flips the right answer, renames the question and changes the points.
		await apiRequest(`/teacher/questions/${a}`, {
			method: "PUT",
			cookie: teacher,
			body: singleChoice("Вопрос А (новый)", ["Нет", "Да"], 0),
		});
		await saveTest(itemId, {
			published: true,
			passPercent: 100,
			questions: [{ questionId: b, points: 10 }],
		});

		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(attempt.questions.map((q) => [q.prompt, q.points])).toEqual([
			["Вопрос А", 3],
			["Вопрос Б: 2 + 2?", 2],
		]);
		expect(attempt.passPercent).toBe(60);
		const graded = await json<AttemptResponse>(await submit(attemptId, { [a]: "o2" }));
		expect(graded.attempt.result).toMatchObject({
			score: 3,
			maxScore: 5,
			passed: true,
			correctCount: 1,
		});

		// A new attempt uses the current version.
		const next = await start(itemId);
		const fresh = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${next}`, { cookie: student }),
		);
		expect(fresh.attempt).toMatchObject({ attemptNumber: 2, maxScore: 10, passPercent: 100 });
	});

	it("passes at 60% by default, and the best attempt counts", async () => {
		const { itemId, a, b } = await publishedTest();
		// Only B right: 2 of 5 = 40%, not passed.
		const first = await start(itemId);
		const failed = await json<AttemptResponse>(await submit(first, { [a]: "o1", [b]: "o2" }));
		expect(failed.attempt.result).toMatchObject({ score: 2, passed: false, correctCount: 1 });
		// Only A right: 3 of 5 = exactly 60%, passed.
		const second = await start(itemId);
		const passed = await json<AttemptResponse>(await submit(second, { [a]: "o2" }));
		expect(passed.attempt.result).toMatchObject({ score: 3, passed: true, correctCount: 1 });
		// Nothing answered: 0, a worse attempt after the pass.
		const third = await start(itemId);
		await json<AttemptResponse>(await submit(third, {}));

		const intro = await json<StudentTestResponse>(
			await apiRequest(`/student/tests/${itemId}`, { cookie: student }),
		);
		expect(intro.test).toMatchObject({ questionCount: 2, maxScore: 5, passPercent: 60 });
		expect(intro.attempts.map((x) => [x.attemptNumber, x.score, x.passed])).toEqual([
			[1, 2, false],
			[2, 3, true],
			[3, 0, false],
		]);
		expect(intro.best?.id).toBe(second);
	});

	it("rejects answers to unknown questions and malformed answers", async () => {
		const { itemId, a } = await publishedTest();
		const attemptId = await start(itemId);
		expect((await submit(attemptId, { "no-such-question": "o1" })).status).toBe(400);
		expect((await submit(attemptId, { [a]: ["o1"] })).status).toBe(400);
		expect((await submit(attemptId, { [a]: 1 })).status).toBe(400);
		// The attempt is still open after rejected submits.
		expect((await submit(attemptId, { [a]: "o2" })).status).toBe(200);
	});

	it("shows tests and attempts only to the right student", async () => {
		const { moduleId, itemId } = await publishedTest();
		const attemptId = await start(itemId);
		// A classmate can take the test but can't see someone else's attempt.
		expect((await apiRequest(`/student/attempts/${attemptId}`, { cookie: classmate })).status).toBe(
			404,
		);
		expect((await submit(attemptId, {}, classmate)).status).toBe(404);
		// Other roles: 403.
		for (const cookie of [teacher, admin]) {
			expect((await apiRequest(`/student/tests/${itemId}`, { cookie })).status).toBe(403);
			expect((await apiRequest(`/student/attempts/${attemptId}`, { cookie })).status).toBe(403);
		}
		expect((await apiRequest(`/student/tests/${itemId}`)).status).toBe(401);

		// Drafts are invisible, and so is a course of another group.
		const draft = await newTest(moduleId);
		expect((await apiRequest(`/student/tests/${draft}`, { cookie: student })).status).toBe(404);
		expect(
			(await apiRequest(`/student/tests/${draft}/attempts`, { method: "POST", cookie: student }))
				.status,
		).toBe(404);
		const outsider = await createUser("tst_outsider", "student");
		const outsiderCookie = await signIn(outsider.login, outsider.password);
		expect((await apiRequest(`/student/tests/${itemId}`, { cookie: outsiderCookie })).status).toBe(
			404,
		);

		// Unpublishing hides the test and its attempts.
		await apiRequest(`/teacher/items/${itemId}`, {
			method: "PATCH",
			cookie: teacher,
			body: { published: false },
		});
		expect((await apiRequest(`/student/attempts/${attemptId}`, { cookie: student })).status).toBe(
			404,
		);
	});

	it("blocks deleting a test students have started", async () => {
		const { itemId } = await publishedTest();
		await start(itemId);
		const response = await apiRequest(`/teacher/items/${itemId}`, {
			method: "DELETE",
			cookie: teacher,
		});
		expect(response.status).toBe(409);
	});

	it("serves the seeded demo tests", async () => {
		const intro = await json<StudentTestResponse>(
			await apiRequest("/student/tests/itm_intro_1_2", { cookie: classmate }),
		);
		expect(intro.test).toMatchObject({ questionCount: 2, maxScore: 2, passPercent: 60 });
		const attemptId = await start("itm_intro_1_2", classmate);
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: classmate }),
		);
		expect(attempt.questions.map((q) => q.id)).toEqual(["itm_intro_1_2:q1", "itm_intro_1_2:q2"]);
	});
});
