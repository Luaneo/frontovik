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
import { apiRequest, createUser, json, signIn, signInDemo } from "./helpers.ts";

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
		deadline?: string | null;
		timeLimitMinutes?: number | null;
		maxAttempts?: number | null;
		showReview?: boolean;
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
			deadline: null,
			timeLimitMinutes: null,
			maxAttempts: null,
			showReview: false,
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
			expired: false,
			// The detailed review is off by default: no answer key.
			questions: [
				{
					questionId: a,
					pointsEarned: 3,
					maxPoints: 3,
					correct: true,
					answer: "o2",
					solution: null,
				},
				{
					questionId: b,
					pointsEarned: 2,
					maxPoints: 2,
					correct: true,
					answer: "o2",
					solution: null,
				},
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

describe("multiple choice, text answer and matching", () => {
	const multipleChoice: QuestionInput = {
		type: "multiple_choice",
		prompt: "Устройства ввода?",
		explanation: "",
		data: {
			options: [
				{ id: "kb", text: "Клавиатура" },
				{ id: "pr", text: "Принтер" },
				{ id: "ms", text: "Мышь" },
			],
			correctOptionIds: ["kb", "ms"],
		},
	};
	const textAnswer: QuestionInput = {
		type: "text_answer",
		prompt: "Что управляет ресурсами компьютера?",
		explanation: "",
		data: { acceptedAnswers: ["операционная система", "ОС"] },
	};
	const matchingQuestion: QuestionInput = {
		type: "matching",
		prompt: "Соотнесите",
		explanation: "",
		data: {
			left: [
				{ id: "l1", text: "Процессор" },
				{ id: "l2", text: "Память" },
				{ id: "l3", text: "SSD" },
				{ id: "l4", text: "Монитор" },
			],
			right: [
				{ id: "r1", text: "Выполнение" },
				{ id: "r2", text: "Рабочие данные" },
				{ id: "r3", text: "Файлы" },
				{ id: "r4", text: "Изображение" },
				{ id: "r5", text: "Лишнее" },
			],
			correctPairs: [
				{ leftId: "l1", rightId: "r1" },
				{ leftId: "l2", rightId: "r2" },
				{ leftId: "l3", rightId: "r3" },
				{ leftId: "l4", rightId: "r4" },
			],
		},
	};

	/** The matching question's right-column ids in this attempt, by text (they change per attempt). */
	async function rightIds(attemptId: string, questionId: string) {
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		const question = attempt.questions.find((q) => q.id === questionId);
		if (question?.type !== "matching") throw new Error("no matching question");
		return (text: string) => question.view.right.find((r) => r.text === text)!.id;
	}

	async function mixedTest() {
		const { courseId, moduleId } = await newCourse();
		const mc = await newQuestion(courseId, multipleChoice);
		const ta = await newQuestion(courseId, textAnswer);
		const mt = await newQuestion(courseId, matchingQuestion);
		const itemId = await newTest(moduleId);
		const saved = await saveTest(itemId, {
			published: true,
			questions: [
				{ questionId: mc, points: 2 },
				{ questionId: ta, points: 2 },
				{ questionId: mt, points: 4 },
			],
		});
		expect(saved.status).toBe(204);
		await apiRequest(`/teacher/courses/${courseId}/groups`, {
			method: "PUT",
			cookie: teacher,
			body: { groupIds: [GROUP] },
		});
		return { itemId, mc, ta, mt };
	}

	it("validates each type's data with a readable message", async () => {
		const { courseId } = await newCourse();
		const post = async (body: unknown) => {
			const response = await apiRequest(`/teacher/courses/${courseId}/questions`, {
				cookie: teacher,
				body,
			});
			expect(response.status).toBe(400);
			return ((await response.json()) as { error: { message: string } }).error.message;
		};
		expect(
			await post({ ...multipleChoice, data: { ...multipleChoice.data, correctOptionIds: [] } }),
		).toBe("Отметьте хотя бы один правильный вариант");
		expect(
			await post({ ...multipleChoice, data: { ...multipleChoice.data, correctOptionIds: ["zz"] } }),
		).toBe("Правильные варианты должны быть среди вариантов ответа");
		await post({ ...textAnswer, data: { acceptedAnswers: [] } });
		await post({ ...textAnswer, data: { acceptedAnswers: ["  "] } });
		const data = matchingQuestion.data as { correctPairs: unknown[] };
		expect(
			await post({
				...matchingQuestion,
				data: { ...matchingQuestion.data, correctPairs: data.correctPairs.slice(1) },
			}),
		).toBe("У каждого левого элемента должна быть своя пара справа");
		expect(
			await post({
				...matchingQuestion,
				data: {
					...matchingQuestion.data,
					correctPairs: [
						{ leftId: "l1", rightId: "r1" },
						{ leftId: "l2", rightId: "r1" },
						{ leftId: "l3", rightId: "r3" },
						{ leftId: "l4", rightId: "r4" },
					],
				},
			}),
		).toBe("У каждого левого элемента должна быть своя пара справа");
	});

	it("keeps answer keys on the server and the shuffled order stable within an attempt", async () => {
		const { itemId, mt } = await mixedTest();
		const attemptId = await start(itemId);
		const first = await apiRequest(`/student/attempts/${attemptId}`, { cookie: student });
		const text = await first.text();
		for (const secret of ["correctOptionIds", "acceptedAnswers", "correctPairs", "операционная"]) {
			expect(text).not.toContain(secret);
		}
		const { attempt } = JSON.parse(text) as AttemptResponse;
		const matching = attempt.questions.find((q) => q.id === mt);
		if (matching?.type !== "matching") throw new Error("no matching question");
		const authored = ["Выполнение", "Рабочие данные", "Файлы", "Изображение", "Лишнее"];
		const order = matching.view.right.map((r) => r.text);
		expect([...order].sort()).toEqual([...authored].sort());
		expect(order).not.toEqual(authored);
		// The authored ids (r1 pairs with l1…) would give the answers away: they are renamed.
		expect(matching.view.right.map((r) => r.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
		expect(text).not.toContain('"r1"');
		// Reloading the attempt shows the same order.
		const again = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		const reloaded = again.attempt.questions.find((q) => q.id === mt);
		expect(reloaded?.type === "matching" && reloaded.view.right.map((r) => r.text)).toEqual(order);
	});

	it("grades every type, with partial credit for matching", async () => {
		const { itemId, mc, ta, mt } = await mixedTest();
		const attemptId = await start(itemId);
		const right = await rightIds(attemptId, mt);
		// Two pairs right, one wrong, one a distractor.
		const matchingAnswer = {
			l1: right("Выполнение"),
			l2: right("Рабочие данные"),
			l3: right("Изображение"),
			l4: right("Лишнее"),
		};
		const { attempt } = await json<AttemptResponse>(
			await submit(attemptId, {
				[mc]: ["ms", "kb"],
				[ta]: "  Операционная   СИСТЕМА ",
				[mt]: matchingAnswer,
			}),
		);
		expect(attempt.result).toMatchObject({ score: 6, maxScore: 8, passed: true, correctCount: 2 });
		expect(attempt.result?.questions).toEqual([
			{
				questionId: mc,
				pointsEarned: 2,
				maxPoints: 2,
				correct: true,
				answer: ["ms", "kb"],
				solution: null,
			},
			{
				questionId: ta,
				pointsEarned: 2,
				maxPoints: 2,
				correct: true,
				answer: "  Операционная   СИСТЕМА ",
				solution: null,
			},
			{
				questionId: mt,
				pointsEarned: 2,
				maxPoints: 4,
				correct: false,
				answer: matchingAnswer,
				solution: null,
			},
		]);
		const events = await listEvents(env.DB, { actorId: "usr_student1", itemId, limit: -1 });
		const graded = events.find((e) => e.type === "test_graded");
		expect(graded?.type === "test_graded" && graded.payload.questions[2]).toEqual({
			questionId: mt,
			pointsEarned: 2,
			maxPoints: 4,
		});

		// A wrong subset and a near-miss text are worth nothing.
		const second = await start(itemId);
		const wrong = await json<AttemptResponse>(await submit(second, { [mc]: ["kb"], [ta]: "ОС." }));
		expect(wrong.attempt.result).toMatchObject({ score: 0, passed: false, correctCount: 0 });
	});

	it("rejects answers of the wrong shape for their type", async () => {
		const { itemId, mc, ta, mt } = await mixedTest();
		const attemptId = await start(itemId);
		expect((await submit(attemptId, { [mc]: "kb" })).status).toBe(400);
		expect((await submit(attemptId, { [ta]: ["ОС"] })).status).toBe(400);
		expect((await submit(attemptId, { [mt]: ["r1"] })).status).toBe(400);
		expect((await submit(attemptId, { [mt]: { l1: 5 } })).status).toBe(400);
		expect((await submit(attemptId, { [ta]: "x".repeat(501) })).status).toBe(400);
		expect((await submit(attemptId, { [mt]: { l1: "r1" } })).status).toBe(200);
	});
});

describe("rewards", () => {
	it("grants achievements when the test is graded, before the cabinet is ever opened", async () => {
		const fresh = await createUser("tst_rewards", "student");
		await env.DB.prepare("INSERT INTO group_students (group_id, student_id) VALUES (?, ?)")
			.bind(GROUP, fresh.id)
			.run();
		const cookie = await signIn(fresh.login, fresh.password);
		const { itemId, a, b } = await publishedTest();
		const attemptId = await start(itemId, cookie);
		expect((await submit(attemptId, { [a]: "o2", [b]: "o2" }, cookie)).status).toBe(200);
		const events = await listEvents(env.DB, { actorId: fresh.id, limit: -1 });
		const granted = events.flatMap((e) =>
			e.type === "achievement_granted" ? [e.payload.achievementId] : [],
		);
		// The course has just this test, so its module and the course are complete too.
		expect(granted.sort()).toEqual(["course_completed", "first_module", "first_test", "flawless"]);
	});
});

describe("deadlines, time limits, attempt limits and the detailed review", () => {
	type Settings = Omit<Parameters<typeof saveTest>[1], "published" | "questions">;

	/** Saves the settings on publishedTest()'s test: A for 3 points, B for 2. */
	async function configure(test: { itemId: string; a: string; b: string }, settings: Settings) {
		const saved = await saveTest(test.itemId, {
			published: true,
			questions: [
				{ questionId: test.a, points: 3 },
				{ questionId: test.b, points: 2 },
			],
			...settings,
		});
		expect(saved.status).toBe(204);
	}

	async function configured(settings: Settings) {
		const test = await publishedTest();
		await configure(test, settings);
		return test;
	}

	const intro = async (itemId: string) =>
		json<StudentTestResponse>(await apiRequest(`/student/tests/${itemId}`, { cookie: student }));

	/** Moves the attempt into the past (started 5 minutes before its end), as if the student had left. */
	async function endedAgo(attemptId: string, seconds: number) {
		const end = Date.now() - seconds * 1000;
		const endsAt = new Date(end).toISOString();
		await env.DB.prepare("UPDATE attempts SET started_at = ?, ends_at = ? WHERE id = ?")
			.bind(new Date(end - 5 * 60_000).toISOString(), endsAt, attemptId)
			.run();
		return endsAt;
	}

	it("saves the settings and shows them to the teacher and the student", async () => {
		const deadline = "2099-01-02T15:30:00+03:00";
		const { itemId } = await configured({
			deadline,
			timeLimitMinutes: 20,
			maxAttempts: 3,
			showReview: true,
		});
		const editor = await json<TestEditorResponse>(
			await apiRequest(`/teacher/tests/${itemId}`, { cookie: teacher }),
		);
		expect(editor.test).toMatchObject({
			deadline: "2099-01-02T12:30:00.000Z",
			timeLimitMinutes: 20,
			maxAttempts: 3,
			showReview: true,
		});
		const { test, blocked } = await intro(itemId);
		expect(test).toMatchObject({
			deadline: "2099-01-02T12:30:00.000Z",
			timeLimitMinutes: 20,
			maxAttempts: 3,
			showReview: true,
		});
		expect(blocked).toBeNull();
	});

	it("rejects invalid settings", async () => {
		const { itemId, a } = await publishedTest();
		const base = { published: true, questions: [{ questionId: a, points: 1 }] };
		for (const bad of [
			{ deadline: "завтра" },
			{ timeLimitMinutes: 0 },
			{ timeLimitMinutes: 1.5 },
			{ maxAttempts: 0 },
			{ maxAttempts: 1000 },
		]) {
			expect((await saveTest(itemId, { ...base, ...bad } as never)).status).toBe(400);
		}
	});

	it("refuses to start after the deadline, but keeps old results readable", async () => {
		const { itemId, a } = await configured({});
		const first = await start(itemId);
		expect((await submit(first, { [a]: "o2" })).status).toBe(200);
		await env.DB.prepare("UPDATE tests SET deadline = ? WHERE item_id = ?")
			.bind(new Date(Date.now() - 60_000).toISOString(), itemId)
			.run();
		expect((await intro(itemId)).blocked).toBe("Срок сдачи теста прошёл.");
		const refused = await apiRequest(`/student/tests/${itemId}/attempts`, {
			method: "POST",
			cookie: student,
		});
		expect(refused.status).toBe(403);
		expect(((await refused.json()) as { error: { message: string } }).error.message).toBe(
			"Срок сдачи теста прошёл.",
		);
		const old = await apiRequest(`/student/attempts/${first}`, { cookie: student });
		expect(old.status).toBe(200);
	});

	it("limits the number of attempts, but an open attempt can always be continued", async () => {
		const test = await configured({ maxAttempts: 2 });
		const { itemId, a } = test;
		const first = await start(itemId);
		expect((await submit(first, { [a]: "o1" })).status).toBe(200);
		const second = await start(itemId);
		// Starting again returns the same open attempt, even at the limit.
		expect(await start(itemId, student, 200)).toBe(second);
		expect((await intro(itemId)).blocked).toBeNull();
		expect((await submit(second, { [a]: "o1" })).status).toBe(200);
		expect((await intro(itemId)).blocked).toBe("Попытки закончились.");
		expect(
			(await apiRequest(`/student/tests/${itemId}/attempts`, { method: "POST", cookie: student }))
				.status,
		).toBe(403);
		// The limit is per student: a classmate still has both attempts.
		await start(itemId, classmate);
		// Raising the limit lets the student try again.
		await configure(test, { maxAttempts: 3 });
		expect((await intro(itemId)).blocked).toBeNull();
	});

	it("ends the attempt at the time limit or the deadline, whichever is first", async () => {
		const { itemId } = await configured({ timeLimitMinutes: 10 });
		const before = Date.now();
		const attemptId = await start(itemId);
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		const ends = Date.parse(attempt.endsAt!);
		expect(ends).toBeGreaterThanOrEqual(before + 10 * 60_000);
		expect(ends).toBeLessThanOrEqual(Date.now() + 10 * 60_000);
		expect(Math.abs(Date.parse(attempt.serverNow) - Date.now())).toBeLessThan(5_000);

		const soon = new Date(Date.now() + 2 * 60_000).toISOString();
		const other = await configured({ timeLimitMinutes: 10, deadline: soon });
		const capped = await start(other.itemId);
		const read = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${capped}`, { cookie: student }),
		);
		expect(read.attempt.endsAt).toBe(soon);

		const unlimited = await configured({});
		const free = await start(unlimited.itemId);
		const freeRead = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${free}`, { cookie: student }),
		);
		expect(freeRead.attempt.endsAt).toBeNull();
	});

	it("applies a deadline set or moved earlier to attempts already open", async () => {
		const test = await configured({ timeLimitMinutes: 60 });
		const attemptId = await start(test.itemId);
		const soon = new Date(Date.now() + 5 * 60_000).toISOString();
		await configure(test, { timeLimitMinutes: 60, deadline: soon });
		const read = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(read.attempt.endsAt).toBe(soon);

		// Moved into the past: the open attempt closes at the deadline and answers are refused.
		await env.DB.prepare("UPDATE attempts SET started_at = ? WHERE id = ?")
			.bind(new Date(Date.now() - 10 * 60_000).toISOString(), attemptId)
			.run();
		const past = new Date(Date.now() - 5 * 60_000).toISOString();
		await env.DB.prepare("UPDATE tests SET deadline = ? WHERE item_id = ?")
			.bind(past, test.itemId)
			.run();
		expect((await submit(attemptId, { [test.a]: "o2" })).status).toBe(409);
		const closed = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(closed.attempt.result).toMatchObject({ score: 0, expired: true });
		expect(closed.attempt.submittedAt).toBe(past);
	});

	it("accepts answers within the grace period after the end", async () => {
		const { itemId, a, b } = await configured({ timeLimitMinutes: 5 });
		const attemptId = await start(itemId);
		await endedAgo(attemptId, 10);
		const late = await json<AttemptResponse>(await submit(attemptId, { [a]: "o2", [b]: "o2" }));
		expect(late.attempt.result).toMatchObject({ score: 5, passed: true, expired: false });
	});

	it("closes an attempt whose time ran out as expired, with no points", async () => {
		const { itemId, a } = await configured({ timeLimitMinutes: 5 });
		const attemptId = await start(itemId);
		const endsAt = await endedAgo(attemptId, 120);
		const refused = await submit(attemptId, { [a]: "o2" });
		expect(refused.status).toBe(409);
		expect(((await refused.json()) as { error: { message: string } }).error.message).toBe(
			"Время на попытку вышло, поэтому ответы не приняты.",
		);
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(attempt.submittedAt).toBe(endsAt);
		expect(attempt.result).toMatchObject({ score: 0, passed: false, expired: true });
		const events = await listEvents(env.DB, { actorId: "usr_student1", itemId, limit: -1 });
		expect(events.map((e) => e.type).sort()).toEqual([
			"test_graded",
			"test_started",
			"test_submitted",
		]);
		expect(events.find((e) => e.type === "test_graded")!.createdAt).toBe(endsAt);
	});

	it("closes an abandoned attempt when the student comes back, so a new one can start", async () => {
		const { itemId } = await configured({ timeLimitMinutes: 5, maxAttempts: 2 });
		const abandoned = await start(itemId);
		await endedAgo(abandoned, 120);
		const { attempts, blocked } = await intro(itemId);
		expect(attempts).toHaveLength(1);
		expect(attempts[0]).toMatchObject({ id: abandoned, score: 0, passed: false });
		expect(attempts[0]!.submittedAt).not.toBeNull();
		expect(blocked).toBeNull();
		const next = await start(itemId);
		expect(next).not.toBe(abandoned);
	});

	it("sends correct answers and explanations only when the review is on", async () => {
		const test = await configured({});
		const { itemId, a } = test;
		const hidden = await json<AttemptResponse>(await submit(await start(itemId), { [a]: "o1" }));
		expect(hidden.attempt.result!.questions.map((q) => q.solution)).toEqual([null, null]);
		expect(JSON.stringify(hidden)).not.toContain("Пояснение к вопросу А");

		// The setting applies to past attempts too: the teacher may open the review after the deadline.
		await configure(test, { showReview: true });
		const shown = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${hidden.attempt.id}`, { cookie: student }),
		);
		expect(shown.attempt.result!.questions.map((q) => q.solution)).toEqual([
			{
				type: "single_choice",
				data: {
					options: [
						{ id: "o1", text: "Нет" },
						{ id: "o2", text: "Да" },
					],
					correctOptionId: "o2",
				},
				explanation: "Пояснение к вопросу А",
			},
			{
				type: "single_choice",
				data: {
					options: [
						{ id: "o1", text: "3" },
						{ id: "o2", text: "4" },
						{ id: "o3", text: "5" },
					],
					correctOptionId: "o2",
				},
				explanation: "",
			},
		]);

		// Never before grading: an open attempt has no result at all.
		const open = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${await start(itemId)}`, { cookie: student }),
		);
		expect(open.attempt.result).toBeNull();
		expect(JSON.stringify(open)).not.toContain("correctOptionId");
	});
});
