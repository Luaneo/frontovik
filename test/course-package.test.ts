// The course «Введение в программирование» from content/intro-programming and its importer.
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { CourseOutlineResponse, StudentCoursesResponse } from "../src/shared/api.ts";
import type { StudentMaterialResponse } from "../src/shared/materials.ts";
import { QUESTION_TYPES, type Answers } from "../src/shared/questions.ts";
import type {
	AttemptQuestion,
	AttemptResponse,
	StartAttemptResponse,
	TestQuestion,
} from "../src/shared/tests.ts";
import {
	type CoursePackage,
	coursePackageStatements,
	parseCoursePackage,
} from "../src/worker/db/course-package.ts";
import { COURSE_IMPORTS } from "../src/worker/db/seed-data.ts";
import { apiRequest, createUser, json, signIn, signInDemo } from "./helpers.ts";

const IMPORT = COURSE_IMPORTS[0];
const course = parseCoursePackage(env.INTRO_COURSE_PACKAGE);

async function runImport(pkg: CoursePackage = course): Promise<void> {
	const statements = coursePackageStatements(pkg, IMPORT);
	await env.DB.batch(statements.map(({ sql, params }) => env.DB.prepare(sql).bind(...params)));
}

/** Row counts of everything the import writes. */
async function contentCounts(): Promise<Record<string, number>> {
	const tables = ["modules", "items", "materials", "tests", "questions", "test_questions"];
	const results = await env.DB.batch(
		tables.map((table) =>
			env.DB.prepare(
				table === "modules" || table === "questions"
					? `SELECT count(*) AS n FROM ${table} WHERE course_id = ?`
					: `SELECT count(*) AS n FROM ${table} t JOIN items i ON i.id = t.${table === "items" ? "id" : "item_id"}
					   JOIN modules m ON m.id = i.module_id WHERE m.course_id = ?`,
			).bind(course.id),
		),
	);
	return Object.fromEntries(
		tables.map((table, index) => [table, (results[index]!.results[0] as { n: number }).n]),
	);
}

/** The answer key of a package question, in the shape the student sends. */
function correctAnswer(question: TestQuestion, shown: AttemptQuestion): Answers[string] {
	switch (question.type) {
		case "single_choice":
			return question.data.correctOptionId;
		case "multiple_choice":
			return question.data.correctOptionIds;
		case "text_answer":
			return question.data.acceptedAnswers[0]!;
		case "matching": {
			// The attempt renames the right items by shown position: match them by text.
			if (shown.type !== "matching") throw new Error(`${question.id} is not shown as matching`);
			const { left, right, correctPairs } = question.data;
			return Object.fromEntries(
				left.map((item) => {
					const rightId = correctPairs.find((pair) => pair.leftId === item.id)!.rightId;
					const text = right.find((candidate) => candidate.id === rightId)!.text;
					return [item.id, shown.view.right.find((candidate) => candidate.text === text)!.id];
				}),
			);
		}
	}
}

describe("the course package", () => {
	it("starts with the ПУД and has self-check tests with every classic question type", () => {
		expect(course.title).toBe("Введение в программирование");
		const first = course.modules.find((module) => module.position === 1)!;
		expect(first.materials.find((item) => item.position === 1)).toMatchObject({
			title: "Правила учебной дисциплины (ПУД)",
			bodyMarkdown: expect.stringContaining("И = 0,5 · СР + 0,5 · ЛБ"),
		});
		const questions = course.modules.flatMap((module) => module.test?.questions ?? []);
		// Every type but programs: those need a code runner, which production doesn't have yet.
		expect(new Set(questions.map((question) => question.type))).toEqual(
			new Set(QUESTION_TYPES.filter((type) => type !== "code")),
		);
		// Every module after the rules ends with its test.
		for (const module of course.modules.slice(1)) {
			expect(module.test?.position).toBe(module.materials.length + 1);
		}
	});

	it("rejects broken packages with a readable list of problems", () => {
		type Raw = {
			schemaVersion: number;
			modules: {
				materials: { id: string; bodyMarkdown: string }[];
				test?: { questions: object[] };
			}[];
		};
		const copy = () => structuredClone(env.INTRO_COURSE_PACKAGE) as Raw;

		const broken = copy();
		const algorithms = broken.modules[1]!;
		algorithms.materials[0]!.bodyMarkdown += "\n\n![Схема](assets/scheme.svg)";
		algorithms.test!.questions[0] = { ...algorithms.test!.questions[0], correctOptionId: "o9" };
		expect(() => parseCoursePackage(broken)).toThrow(
			/Изображения из пакета импорт пока не поддерживает[^]*Отметьте правильный вариант ответа/,
		);

		const duplicate = copy();
		duplicate.modules[1]!.materials[1]!.id = duplicate.modules[1]!.materials[0]!.id;
		expect(() => parseCoursePackage(duplicate)).toThrow("Идентификаторы в пакете повторяются");

		expect(() => parseCoursePackage({ ...copy(), schemaVersion: 2 })).toThrow(/schemaVersion/);
	});
});

describe("importing the course", () => {
	let teacher: string;
	let student: string;

	beforeAll(async () => {
		await runImport();
		teacher = await signInDemo("teacher");
		student = await signInDemo("student1");
	});

	it("gives the demo group the course, first in the list, with the ПУД first", async () => {
		const { courses } = await json<StudentCoursesResponse>(
			await apiRequest("/student/courses", { cookie: student }),
			200,
		);
		expect(courses.map((item) => item.title)).toEqual([
			"Введение в программирование",
			"Демокурс: как устроен компьютер",
		]);

		const outline = await json<CourseOutlineResponse>(
			await apiRequest(`/student/courses/${course.id}`, { cookie: student }),
			200,
		);
		expect(outline.course.modules.map((module) => module.title)).toEqual(
			course.modules.map((module) => module.title),
		);
		const pud = outline.course.modules[0]!.items[0]!;
		expect(pud).toMatchObject({ kind: "material", title: "Правила учебной дисциплины (ПУД)" });

		const { material } = await json<StudentMaterialResponse>(
			await apiRequest(`/student/materials/${pud.id}`, { cookie: student }),
			200,
		);
		expect(material.body).toContain("## Система оценивания");
	});

	it("is owned by the demo teacher, who can edit it", async () => {
		expect((await apiRequest(`/teacher/courses/${course.id}`, { cookie: teacher })).status).toBe(
			200,
		);
	});

	it("keeps other students and teachers out", async () => {
		const outsider = await createUser("tst_vvp_student", "student");
		const outsiderCookie = await signIn(outsider.login, outsider.password);
		expect(
			(await apiRequest(`/student/courses/${course.id}`, { cookie: outsiderCookie })).status,
		).toBe(404);
		const stranger = await createUser("tst_vvp_teacher", "teacher");
		const strangerCookie = await signIn(stranger.login, stranger.password);
		expect(
			(await apiRequest(`/teacher/courses/${course.id}`, { cookie: strangerCookie })).status,
		).toBe(404);
		expect((await apiRequest(`/teacher/courses/${course.id}`, { cookie: student })).status).toBe(
			403,
		);
	});

	it("passes every test with full marks when answered with the package's answer key", async () => {
		const other = await signInDemo("student2");
		for (const module of course.modules) {
			const test = module.test;
			if (!test) continue;
			const { attemptId } = await json<StartAttemptResponse>(
				await apiRequest(`/student/tests/${test.id}/attempts`, { method: "POST", cookie: other }),
				201,
			);
			const { attempt } = await json<AttemptResponse>(
				await apiRequest(`/student/attempts/${attemptId}`, { cookie: other }),
				200,
			);
			const answers = Object.fromEntries(
				test.questions.map((question) => [
					question.id,
					correctAnswer(
						question,
						attempt.questions.find((shown) => shown.id === question.id)!,
					),
				]),
			);
			const graded = await json<AttemptResponse>(
				await apiRequest(`/student/attempts/${attemptId}/submit`, {
					cookie: other,
					body: { answers },
				}),
				200,
			);
			const maxScore = test.questions.reduce((sum, question) => sum + question.points, 0);
			expect(graded.attempt.result, test.title).toMatchObject({ score: maxScore, passed: true });
			// The self-check tests show the answer key after grading.
			expect(graded.attempt.result!.questions.every((q) => q.solution !== null)).toBe(true);
		}
	});

	it("runs once: a re-import adds nothing and doesn't undo the teacher's deletions", async () => {
		const before = await contentCounts();
		expect(before).toMatchObject({
			modules: course.modules.length,
			questions: course.modules.reduce((n, module) => n + (module.test?.questions.length ?? 0), 0),
		});
		const firstTest = course.modules.find((module) => module.test)!.test!;
		const removed = firstTest.questions.at(-1)!.id;
		await env.DB.prepare("DELETE FROM test_questions WHERE item_id = ? AND question_id = ?")
			.bind(firstTest.id, removed)
			.run();

		await runImport();

		expect(await contentCounts()).toEqual({
			...before,
			test_questions: before.test_questions! - 1,
		});
		const row = await env.DB.prepare(
			"SELECT 1 FROM test_questions WHERE item_id = ? AND question_id = ?",
		)
			.bind(firstTest.id, removed)
			.first();
		expect(row).toBeNull();
	});
});
