/**
 * Programming questions (ticket #13): languages, limits, verdicts, and how a run of the code
 * runner (judge/) becomes per-test verdicts. Pure and shared: the Worker grades with it, and the
 * browser shows the same labels.
 */

/** Languages the runner image supports; a teacher allows some of them per question. */
export const CODE_LANGUAGES = [
	"c",
	"cpp",
	"python",
	"javascript",
	"java",
	"go",
	"rust",
	"pascal",
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const CODE_LANGUAGE_LABELS: Record<CodeLanguage, string> = {
	c: "C",
	cpp: "C++",
	python: "Python 3",
	javascript: "JavaScript (Node.js)",
	java: "Java",
	go: "Go",
	rust: "Rust",
	pascal: "Pascal (Free Pascal)",
};

export const CODE_LIMITS = {
	timeLimitMs: { min: 100, max: 10_000, default: 1000 },
	memoryLimitMb: { min: 32, max: 512, default: 256 },
	maxTests: 30,
	/** Per test input and per expected output. */
	maxTestChars: 20_000,
	maxSourceChars: 65_536,
} as const;

/** One test of a programming question. Samples are shown to the student; the rest are hidden. */
export interface CodeTest {
	id: string;
	input: string;
	output: string;
	sample: boolean;
}

export type Verdict =
	| "accepted"
	| "wrong_answer"
	| "time_limit"
	| "runtime_error"
	| "output_limit"
	| "compile_error";

export const VERDICT_LABELS: Record<Verdict, string> = {
	accepted: "Принято",
	wrong_answer: "Неправильный ответ",
	time_limit: "Превышено время",
	runtime_error: "Ошибка выполнения",
	output_limit: "Слишком большой вывод",
	compile_error: "Ошибка компиляции",
};

export interface CodeTestResult {
	testId: string;
	verdict: Verdict;
	/** Wall time of the run; null when the program didn't run. */
	timeMs: number | null;
}

/**
 * What grading found, stored with the student's answer. Written by the server only: a submitted
 * answer that carries its own judgement is rejected.
 */
export interface CodeJudgement {
	/** The compiler's message when the program didn't build; then every test failed. */
	compileError: string | null;
	tests: CodeTestResult[];
}

// ---- the runner's protocol (judge/runner.mjs) -------------------------------------------------

export interface RunnerRequest {
	language: CodeLanguage;
	source: string;
	inputs: string[];
	timeLimitMs: number;
	memoryLimitMb: number;
}

export interface RunnerRun {
	status: "ok" | "timeout" | "runtime_error" | "output_limit";
	exitCode: number | null;
	signal: string | null;
	stdout: string;
	stderr: string;
	timeMs: number;
}

export interface RunnerResponse {
	compile: { ok: boolean; output: string };
	runs: RunnerRun[];
}

// ---- grading ----------------------------------------------------------------------------------

/** Line endings, trailing spaces of each line and trailing empty lines don't matter. */
export function normalizeOutput(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) => line.trimEnd())
		.join("\n")
		.replace(/\n+$/, "");
}

export function outputsMatch(expected: string, actual: string): boolean {
	return normalizeOutput(expected) === normalizeOutput(actual);
}

function verdictOf(test: CodeTest, run: RunnerRun | undefined): Verdict {
	if (!run) return "runtime_error";
	if (run.status === "timeout") return "time_limit";
	if (run.status === "output_limit") return "output_limit";
	if (run.status === "runtime_error") return "runtime_error";
	return outputsMatch(test.output, run.stdout) ? "accepted" : "wrong_answer";
}

/** Verdicts for `tests`, given the runner's answer for their inputs (in the same order). */
export function judge(tests: readonly CodeTest[], response: RunnerResponse): CodeJudgement {
	if (!response.compile.ok) {
		return {
			compileError: response.compile.output.trim() || "Программа не скомпилировалась.",
			tests: tests.map((test) => ({ testId: test.id, verdict: "compile_error", timeMs: null })),
		};
	}
	return {
		compileError: null,
		tests: tests.map((test, index) => {
			const run = response.runs[index];
			return { testId: test.id, verdict: verdictOf(test, run), timeMs: run?.timeMs ?? null };
		}),
	};
}

/** The share of tests passed, from 0 to 1. Only results for the question's own tests count. */
export function passedShare(tests: readonly CodeTest[], judgement: CodeJudgement | undefined) {
	if (!judgement || tests.length === 0) return 0;
	const accepted = new Set(
		judgement.tests.filter((t) => t.verdict === "accepted").map((t) => t.testId),
	);
	return tests.filter((test) => accepted.has(test.id)).length / tests.length;
}

// ---- running on examples (student) / on every test (teacher) ----------------------------------

/** One test of a trial run, with what the program printed. */
export interface TrialTestResult extends CodeTestResult {
	input: string;
	expected: string;
	/** The program's output, cut to TRIAL_OUTPUT_CHARS. */
	actual: string;
	stderr: string;
	sample: boolean;
}

export interface TrialRunResult {
	compileError: string | null;
	tests: TrialTestResult[];
}

export const TRIAL_OUTPUT_CHARS = 4000;

export function trialResult(tests: readonly CodeTest[], response: RunnerResponse): TrialRunResult {
	const judged = judge(tests, response);
	return {
		compileError: judged.compileError,
		tests: judged.tests.map((result, index) => {
			const test = tests[index]!;
			const run = response.runs[index];
			return {
				...result,
				input: test.input,
				expected: test.output,
				actual: (run?.stdout ?? "").slice(0, TRIAL_OUTPUT_CHARS),
				stderr: (run?.stderr ?? "").slice(0, TRIAL_OUTPUT_CHARS),
				sample: test.sample,
			};
		}),
	};
}

/** POST /api/student/attempts/:attemptId/run */
export interface StudentRunRequest {
	questionId: string;
	language: CodeLanguage;
	source: string;
}

/** POST /api/teacher/courses/:courseId/code-check: the reference solution on every test. */
export interface TeacherCheckRequest {
	language: CodeLanguage;
	source: string;
	timeLimitMs: number;
	memoryLimitMb: number;
	tests: CodeTest[];
}

export interface TrialRunResponse {
	result: TrialRunResult;
}
