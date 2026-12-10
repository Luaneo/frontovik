/**
 * Programming questions (#13) through the API, with the fake runner (JUDGE_MODE = "fake" in
 * vitest.config.ts): a marker in the source such as `// #sum` picks what the "program" does.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import {
	type CodeTest,
	judge,
	outputsMatch,
	passedShare,
	type RunnerRun,
	type TrialRunResponse,
} from "../src/shared/code.ts";
import type { CreateCourseResponse, CreatedResponse } from "../src/shared/materials.ts";
import type { QuestionViewMap } from "../src/shared/questions.ts";
import type { AttemptResponse, QuestionInput, StartAttemptResponse } from "../src/shared/tests.ts";
import worker from "../src/worker/index.ts";
import { judgeConfigured } from "../src/worker/judge.ts";
import { NO_JUDGE_MESSAGE } from "../src/worker/tests.ts";
import { apiRequest, createUser, json, signIn, signInDemo } from "./helpers.ts";

const GROUP = "grp_ivt101"; // taught by `teacher`, students student1 and student2

let teacher: string;
let otherTeacher: string;
let student: string;
let classmate: string;

beforeAll(async () => {
	teacher = await signInDemo("teacher");
	student = await signInDemo("student1");
	classmate = await signInDemo("student2");
	const t2 = await createUser("code_teacher2", "teacher");
	otherTeacher = await signIn(t2.login, t2.password);
});

const TESTS: CodeTest[] = [
	{ id: "t1", input: "2 3", output: "5", sample: true },
	{ id: "t2", input: "-7 10", output: "3", sample: false },
	{ id: "t3", input: "100 1", output: "101", sample: false },
	{ id: "t4", input: "0 0", output: "0", sample: false },
];

function sumQuestion(tests: CodeTest[] = TESTS, languages = ["python", "cpp"]): QuestionInput {
	return {
		type: "code",
		prompt: "Выведите сумму двух чисел",
		explanation: "Считайте два числа и выведите их сумму.",
		data: {
			languages: languages as ("python" | "cpp")[],
			timeLimitMs: 1000,
			memoryLimitMb: 256,
			tests,
		},
	} as QuestionInput;
}

const SUM = "a, b = map(int, input().split())\nprint(a + b)  # #sum";

async function newCourse() {
	const course = await json<CreateCourseResponse>(
		await apiRequest("/teacher/courses", {
			cookie: teacher,
			body: { title: "Курс с программами", description: "" },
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

async function newQuestion(courseId: string, input: QuestionInput) {
	const response = await apiRequest(`/teacher/courses/${courseId}/questions`, {
		cookie: teacher,
		body: input,
	});
	return (await json<CreatedResponse>(response, 201)).id;
}

/** A published test with one code question (10 points) and one single choice (2 points). */
async function codeTest(options: { showReview?: boolean } = {}) {
	const { courseId, moduleId } = await newCourse();
	const code = await newQuestion(courseId, sumQuestion());
	const choice = await newQuestion(courseId, {
		type: "single_choice",
		prompt: "Python — интерпретируемый язык?",
		explanation: "",
		data: {
			options: [
				{ id: "a", text: "Да" },
				{ id: "b", text: "Нет" },
			],
			correctOptionId: "a",
		},
	});
	const itemId = (
		await json<CreatedResponse>(
			await apiRequest(`/teacher/modules/${moduleId}/tests`, {
				cookie: teacher,
				body: { title: "Программы" },
			}),
			201,
		)
	).id;
	const saved = await apiRequest(`/teacher/tests/${itemId}`, {
		method: "PUT",
		cookie: teacher,
		body: {
			title: "Программы",
			published: true,
			passPercent: 60,
			showReview: options.showReview ?? false,
			questions: [
				{ questionId: code, points: 10 },
				{ questionId: choice, points: 2 },
			],
		},
	});
	expect(saved.status).toBe(204);
	const assigned = await apiRequest(`/teacher/courses/${courseId}/groups`, {
		method: "PUT",
		cookie: teacher,
		body: { groupIds: [GROUP] },
	});
	expect(assigned.status).toBe(204);
	return { courseId, itemId, code, choice };
}

async function start(itemId: string, cookie = student) {
	const response = await apiRequest(`/student/tests/${itemId}/attempts`, {
		method: "POST",
		cookie,
	});
	return (await json<StartAttemptResponse>(response, 201)).attemptId;
}

function submit(attemptId: string, answers: Record<string, unknown>, cookie = student) {
	return apiRequest(`/student/attempts/${attemptId}/submit`, { cookie, body: { answers } });
}

function run(attemptId: string, body: Record<string, unknown>, cookie = student) {
	return apiRequest(`/student/attempts/${attemptId}/run`, { cookie, body });
}

describe("grading helpers", () => {
	it("compares outputs ignoring line endings and trailing spaces only", () => {
		expect(outputsMatch("1 2\n3", "1 2  \r\n3\n\n")).toBe(true);
		expect(outputsMatch("1 2", " 1 2")).toBe(false);
		expect(outputsMatch("1 2", "1  2")).toBe(false);
		expect(outputsMatch("a\n\nb", "a\nb")).toBe(false);
		expect(outputsMatch("", "\n")).toBe(true);
	});

	it("turns runner statuses into verdicts", () => {
		const ran = (status: RunnerRun["status"], stdout = ""): RunnerRun => ({
			status,
			exitCode: status === "ok" ? 0 : 1,
			signal: null,
			stdout,
			stderr: "",
			timeMs: 5,
		});
		const judged = judge(TESTS, {
			compile: { ok: true, output: "" },
			runs: [ran("ok", "5\n"), ran("timeout"), ran("output_limit")], // t4 has no run
		});
		expect(judged.tests.map((t) => t.verdict)).toEqual([
			"accepted",
			"time_limit",
			"output_limit",
			"runtime_error",
		]);
		expect(passedShare(TESTS, judged)).toBe(0.25);
		// Results for tests the question doesn't have don't count.
		expect(
			passedShare(TESTS, {
				compileError: null,
				tests: [{ testId: "zzz", verdict: "accepted", timeMs: 1 }],
			}),
		).toBe(0);
		expect(passedShare(TESTS, undefined)).toBe(0);
		const failed = judge(TESTS, { compile: { ok: false, output: "  " }, runs: [] });
		expect(failed.compileError).toBe("Программа не скомпилировалась.");
	});
});

describe("code questions in the bank", () => {
	it("stores a program task and validates its tests and languages", async () => {
		const { courseId } = await newCourse();
		const id = await newQuestion(courseId, sumQuestion());
		const bank = await json<{ questions: { id: string; data: unknown }[] }>(
			await apiRequest(`/teacher/courses/${courseId}/questions`, { cookie: teacher }),
		);
		expect(bank.questions.find((q) => q.id === id)?.data).toEqual(sumQuestion().data);

		const invalid: [string, QuestionInput][] = [
			["no tests", sumQuestion([])],
			["no languages", sumQuestion(TESTS, [])],
			["repeated languages", sumQuestion(TESTS, ["python", "python"])],
			["unknown language", sumQuestion(TESTS, ["cobol"])],
			["repeated test ids", sumQuestion([TESTS[0]!, { ...TESTS[1]!, id: "t1" }])],
		];
		for (const [, input] of invalid) {
			const response = await apiRequest(`/teacher/courses/${courseId}/questions`, {
				cookie: teacher,
				body: input,
			});
			expect(response.status).toBe(400);
		}
		const tooSlow = sumQuestion();
		(tooSlow.data as { timeLimitMs: number }).timeLimitMs = 60_000;
		expect(
			(
				await apiRequest(`/teacher/courses/${courseId}/questions`, {
					cookie: teacher,
					body: tooSlow,
				})
			).status,
		).toBe(400);
	});
});

describe("attempts with a program", () => {
	it("shows the samples and only the number of hidden tests", async () => {
		const { itemId, code } = await codeTest();
		const attemptId = await start(itemId);
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		const question = attempt.questions.find((q) => q.id === code)!;
		expect(question.type).toBe("code");
		expect(question.view).toEqual({
			languages: ["python", "cpp"],
			timeLimitMs: 1000,
			memoryLimitMb: 256,
			samples: [{ id: "t1", input: "2 3", output: "5" }],
			hiddenTests: 3,
		} satisfies QuestionViewMap["code"]);
		// Hidden inputs and outputs never reach the student.
		const raw = JSON.stringify(attempt);
		expect(raw).not.toContain("-7 10");
		expect(raw).not.toContain("101");
		await submit(attemptId, {});
	});

	it("runs a program on the samples only, without using the attempt", async () => {
		const { itemId, code } = await codeTest();
		const attemptId = await start(itemId);
		const result = await json<TrialRunResponse>(
			await run(attemptId, { questionId: code, language: "python", source: SUM }),
		);
		expect(result.result).toEqual({
			compileError: null,
			tests: [
				{
					testId: "t1",
					verdict: "accepted",
					timeMs: 3,
					input: "2 3",
					expected: "5",
					actual: "5\n",
					stderr: "",
					sample: true,
				},
			],
		});
		const wrong = await json<TrialRunResponse>(
			await run(attemptId, { questionId: code, language: "cpp", source: "// #echo" }),
		);
		expect(wrong.result.tests.map((t) => t.verdict)).toEqual(["wrong_answer"]);
		const broken = await json<TrialRunResponse>(
			await run(attemptId, { questionId: code, language: "cpp", source: "// #compile-error" }),
		);
		expect(broken.result.compileError).toContain("error");
		expect(broken.result.tests.map((t) => t.verdict)).toEqual(["compile_error"]);

		// The attempt is still open and nothing was graded.
		const { attempt } = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(attempt.submittedAt).toBeNull();
		expect(attempt.result).toBeNull();
		await submit(attemptId, {});
	});

	it("refuses runs that don't fit the attempt", async () => {
		const { itemId, code, choice } = await codeTest();
		const attemptId = await start(itemId);
		// Not a programming question, or not in this attempt: 404.
		expect(
			(await run(attemptId, { questionId: choice, language: "python", source: SUM })).status,
		).toBe(404);
		expect(
			(await run(attemptId, { questionId: "nope", language: "python", source: SUM })).status,
		).toBe(404);
		// A language the teacher didn't allow, or one we don't know: 400.
		expect((await run(attemptId, { questionId: code, language: "java", source: SUM })).status).toBe(
			400,
		);
		expect(
			(await run(attemptId, { questionId: code, language: "cobol", source: SUM })).status,
		).toBe(400);
		// Somebody else's attempt: 404.
		expect(
			(await run(attemptId, { questionId: code, language: "python", source: SUM }, classmate))
				.status,
		).toBe(404);
		// A teacher isn't a student: 403.
		expect(
			(await run(attemptId, { questionId: code, language: "python", source: SUM }, teacher)).status,
		).toBe(403);
		// After the submit: 409.
		expect((await submit(attemptId, {})).status).toBe(200);
		expect(
			(await run(attemptId, { questionId: code, language: "python", source: SUM })).status,
		).toBe(409);
	});

	it("allows one run per student at a time", async () => {
		const { itemId, code } = await codeTest();
		const attemptId = await start(itemId);
		const lock = new Date(Date.now() + 60_000).toISOString();
		await env.DB.prepare("INSERT INTO judge_locks (user_id, expires_at) VALUES (?, ?)")
			.bind("usr_student1", lock)
			.run();
		const busy = await run(attemptId, { questionId: code, language: "python", source: SUM });
		expect(busy.status).toBe(429);
		expect(((await busy.json()) as { error: { code: string } }).error.code).toBe(
			"too_many_requests",
		);
		// An expired lock (a request that died) doesn't block.
		await env.DB.prepare("UPDATE judge_locks SET expires_at = ? WHERE user_id = ?")
			.bind(new Date(Date.now() - 1000).toISOString(), "usr_student1")
			.run();
		expect(
			(await run(attemptId, { questionId: code, language: "python", source: SUM })).status,
		).toBe(200);
		// A finished run frees the lock.
		const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM judge_locks WHERE user_id = ?")
			.bind("usr_student1")
			.first<{ n: number }>();
		expect(left?.n).toBe(0);
		await submit(attemptId, {});
	});

	it("judges the program at submit, with partial credit per passed test", async () => {
		const { itemId, code, choice } = await codeTest();
		const cases: [string, number, string[]][] = [
			["# #sum", 10, ["accepted", "accepted", "accepted", "accepted"]],
			["# #echo", 0, ["wrong_answer", "wrong_answer", "wrong_answer", "wrong_answer"]],
			["# #timeout", 0, ["time_limit", "time_limit", "time_limit", "time_limit"]],
			["# #crash", 0, ["runtime_error", "runtime_error", "runtime_error", "runtime_error"]],
			["# #compile-error", 0, ["compile_error", "compile_error", "compile_error", "compile_error"]],
		];
		for (const [source, points, verdicts] of cases) {
			const attemptId = await start(itemId);
			const { attempt } = await json<AttemptResponse>(
				await submit(attemptId, {
					[code]: { language: "python", source },
					[choice]: "a",
				}),
			);
			const result = attempt.result!.questions.find((q) => q.questionId === code)!;
			expect(result.pointsEarned, source).toBe(points);
			expect(result.correct).toBe(points === 10);
			const answer = result.answer as { judgement: { tests: { verdict: string }[] } };
			expect(
				answer.judgement.tests.map((t) => t.verdict),
				source,
			).toEqual(verdicts);
			expect(attempt.result!.score).toBe(points + 2);
		}
	});

	it("gives a share of the points for a share of the tests", async () => {
		const { courseId, moduleId } = await newCourse();
		// #echo passes exactly the tests whose output equals the input.
		const code = await newQuestion(
			courseId,
			sumQuestion([
				{ id: "a", input: "7", output: "7", sample: true },
				{ id: "b", input: "1 2", output: "3", sample: false },
				{ id: "c", input: "x", output: "x", sample: false },
				{ id: "d", input: "4 4", output: "8", sample: false },
			]),
		);
		const itemId = (
			await json<CreatedResponse>(
				await apiRequest(`/teacher/modules/${moduleId}/tests`, {
					cookie: teacher,
					body: { title: "Эхо" },
				}),
				201,
			)
		).id;
		await apiRequest(`/teacher/tests/${itemId}`, {
			method: "PUT",
			cookie: teacher,
			body: {
				title: "Эхо",
				published: true,
				passPercent: 60,
				questions: [{ questionId: code, points: 6 }],
			},
		});
		await apiRequest(`/teacher/courses/${courseId}/groups`, {
			method: "PUT",
			cookie: teacher,
			body: { groupIds: [GROUP] },
		});
		const attemptId = await start(itemId);
		const { attempt } = await json<AttemptResponse>(
			await submit(attemptId, { [code]: { language: "cpp", source: "// #echo" } }),
		);
		expect(attempt.result!.score).toBe(3);
		expect(attempt.result!.passed).toBe(false);
	});

	it("rejects a judgement or a disallowed language in the answer", async () => {
		const { itemId, code } = await codeTest();
		const attemptId = await start(itemId);
		const forged = await submit(attemptId, {
			[code]: {
				language: "python",
				source: "print(0)",
				judgement: {
					compileError: null,
					tests: TESTS.map((t) => ({ testId: t.id, verdict: "accepted", timeMs: 1 })),
				},
			},
		});
		expect(forged.status).toBe(400);
		expect((await submit(attemptId, { [code]: { language: "java", source: SUM } })).status).toBe(
			400,
		);
		// The attempt is still open after a rejected submit.
		expect((await submit(attemptId, { [code]: { language: "python", source: SUM } })).status).toBe(
			200,
		);
	});

	it("doesn't run an empty program", async () => {
		const { itemId, code } = await codeTest();
		const attemptId = await start(itemId);
		const { attempt } = await json<AttemptResponse>(
			await submit(attemptId, { [code]: { language: "python", source: "   " } }),
		);
		const result = attempt.result!.questions.find((q) => q.questionId === code)!;
		expect(result.pointsEarned).toBe(0);
		expect((result.answer as { judgement?: unknown }).judgement).toBeUndefined();
	});

	it("keeps the attempt open when the runner is down, unless its time is up", async () => {
		const { itemId, code, choice } = await codeTest();
		const answers = { [code]: { language: "python", source: "# #runner-down" }, [choice]: "a" };
		// Time left (here: no end at all): the student is told to try again.
		const attemptId = await start(itemId);
		const down = await submit(attemptId, answers);
		expect(down.status).toBe(503);
		expect(((await down.json()) as { error: { code: string } }).error.code).toBe("unavailable");
		const open = await json<AttemptResponse>(
			await apiRequest(`/student/attempts/${attemptId}`, { cookie: student }),
		);
		expect(open.attempt.submittedAt).toBeNull();
		// The same in a trial run.
		expect(
			(await run(attemptId, { questionId: code, language: "python", source: "# #runner-down" }))
				.status,
		).toBe(503);

		// The attempt's time has just run out: the other answers are graded, the program is not.
		await env.DB.prepare("UPDATE attempts SET ends_at = ? WHERE id = ?")
			.bind(new Date(Date.now() - 5000).toISOString(), attemptId)
			.run();
		const { attempt } = await json<AttemptResponse>(await submit(attemptId, answers));
		expect(attempt.result!.score).toBe(2);
		const program = attempt.result!.questions.find((q) => q.questionId === code)!;
		expect(program.pointsEarned).toBe(0);
		expect((program.answer as { source: string; judgement?: unknown }).source).toContain(
			"#runner-down",
		);
		expect((program.answer as { judgement?: unknown }).judgement).toBeUndefined();
	});

	it("reviews only the sample tests", async () => {
		const { itemId, code } = await codeTest({ showReview: true });
		const attemptId = await start(itemId);
		const { attempt } = await json<AttemptResponse>(
			await submit(attemptId, { [code]: { language: "python", source: SUM } }),
		);
		const solution = attempt.result!.questions.find((q) => q.questionId === code)!.solution!;
		expect(solution.explanation).toBe("Считайте два числа и выведите их сумму.");
		expect((solution.data as { tests: CodeTest[] }).tests).toEqual([TESTS[0]]);
		expect(JSON.stringify(attempt)).not.toContain("-7 10");
	});
});

describe("teacher's reference check", () => {
	const body = {
		language: "cpp",
		source: "// #sum",
		timeLimitMs: 1000,
		memoryLimitMb: 256,
		tests: TESTS,
	};

	it("runs the reference solution on every test for the course owner", async () => {
		const { courseId } = await newCourse();
		const result = await json<TrialRunResponse>(
			await apiRequest(`/teacher/courses/${courseId}/code-check`, { cookie: teacher, body }),
		);
		expect(result.result.tests.map((t) => [t.testId, t.verdict, t.sample])).toEqual([
			["t1", "accepted", true],
			["t2", "accepted", false],
			["t3", "accepted", false],
			["t4", "accepted", false],
		]);
		const wrong = await json<TrialRunResponse>(
			await apiRequest(`/teacher/courses/${courseId}/code-check`, {
				cookie: teacher,
				body: { ...body, tests: [{ ...TESTS[1]!, output: "4" }] },
			}),
		);
		expect(wrong.result.tests[0]).toMatchObject({ verdict: "wrong_answer", actual: "3\n" });
	});

	it("is only for the course's own teacher", async () => {
		const { courseId } = await newCourse();
		const path = `/teacher/courses/${courseId}/code-check`;
		expect((await apiRequest(path, { cookie: otherTeacher, body })).status).toBe(404);
		expect((await apiRequest(path, { cookie: student, body })).status).toBe(403);
		expect((await apiRequest(path, { body })).status).toBe(401);
		expect((await apiRequest(path, { cookie: teacher, body: { ...body, tests: [] } })).status).toBe(
			400,
		);
		expect(
			(await apiRequest(path, { cookie: teacher, body: { ...body, language: "cobol" } })).status,
		).toBe(400);
	});
});

describe("a deployment without a runner", () => {
	// As production is until the container or JUDGE_URL is set up.
	const bare = { ...env, JUDGE_MODE: "", JUDGE_URL: "" };

	async function bareRequest(path: string, method: string, body: unknown) {
		const ctx = createExecutionContext();
		const response = await worker.fetch(
			new Request(`http://lms.test/api${path}`, {
				method,
				headers: { Cookie: teacher, "Content-Type": "application/json" },
				body: JSON.stringify(body),
			}),
			bare,
			ctx,
		);
		await waitOnExecutionContext(ctx);
		return response;
	}

	it("knows whether a runner is configured", () => {
		expect(judgeConfigured({ env, exports: null })).toBe(true);
		expect(judgeConfigured({ env: bare, exports: null })).toBe(false);
		expect(
			judgeConfigured({ env: { ...bare, JUDGE_URL: "http://judge:8080" }, exports: null }),
		).toBe(true);
		expect(judgeConfigured({ env: { ...bare, JUDGE_CONTAINER: "1" }, exports: null })).toBe(true);
	});

	it("keeps a test with a program as a draft, and says why", async () => {
		const { courseId, moduleId } = await newCourse();
		const code = await newQuestion(courseId, sumQuestion());
		const itemId = (
			await json<CreatedResponse>(
				await apiRequest(`/teacher/modules/${moduleId}/tests`, {
					cookie: teacher,
					body: { title: "Черновик" },
				}),
				201,
			)
		).id;
		const test = (published: boolean) => ({
			title: "Черновик",
			published,
			passPercent: 60,
			questions: [{ questionId: code, points: 5 }],
		});
		// A draft with a program is fine, publishing it is not: by the builder or by the outline.
		expect((await bareRequest(`/teacher/tests/${itemId}`, "PUT", test(false))).status).toBe(204);
		for (const response of [
			await bareRequest(`/teacher/tests/${itemId}`, "PUT", test(true)),
			await bareRequest(`/teacher/items/${itemId}`, "PATCH", { published: true }),
		]) {
			expect(response.status).toBe(400);
			expect(((await response.json()) as { error: { message: string } }).error.message).toBe(
				NO_JUDGE_MESSAGE,
			);
		}
		// The reference check has nothing to run on.
		const check = await bareRequest(`/teacher/courses/${courseId}/code-check`, "POST", {
			language: "cpp",
			source: "// #sum",
			timeLimitMs: 1000,
			memoryLimitMb: 256,
			tests: TESTS,
		});
		expect(check.status).toBe(503);
		expect(((await check.json()) as { error: { code: string } }).error.code).toBe("unavailable");
		// With a runner the same test publishes.
		expect(
			(
				await apiRequest(`/teacher/items/${itemId}`, {
					method: "PATCH",
					cookie: teacher,
					body: { published: true },
				})
			).status,
		).toBe(204);
	});
});
