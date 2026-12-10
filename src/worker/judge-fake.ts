/**
 * A stand-in for the code runner, used when JUDGE_MODE is "fake" (API tests and browser tests,
 * so they need no Docker). It doesn't compile anything: a marker in the source picks the
 * behaviour, so tests can write ordinary-looking programs with a comment such as `// #sum`.
 *
 * #runner-down    the runner doesn't answer (null: judge.ts turns it into its 503)
 * #compile-error  the build fails
 * #timeout        every run times out
 * #crash          every run exits with an error
 * #sum            prints the sum of the integers in the input
 * #echo           prints the input back
 * otherwise       prints nothing
 */
import type { RunnerRequest, RunnerResponse, RunnerRun } from "../shared/code.ts";

function runOnce(source: string, input: string, timeLimitMs: number): RunnerRun {
	const ok = { status: "ok", exitCode: 0, signal: null, stderr: "", timeMs: 3 } as const;
	if (source.includes("#timeout")) {
		return {
			status: "timeout",
			exitCode: null,
			signal: "SIGKILL",
			stdout: "",
			stderr: "",
			timeMs: timeLimitMs,
		};
	}
	if (source.includes("#crash")) {
		return {
			status: "runtime_error",
			exitCode: 139,
			signal: null,
			stdout: "",
			stderr: "Segmentation fault",
			timeMs: 3,
		};
	}
	if (source.includes("#sum")) {
		const sum = (input.match(/-?\d+/g) ?? []).reduce((total, n) => total + Number(n), 0);
		return { ...ok, stdout: `${sum}\n` };
	}
	if (source.includes("#echo")) return { ...ok, stdout: input };
	return { ...ok, stdout: "" };
}

export function fakeRun(request: RunnerRequest): RunnerResponse | null {
	if (request.source.includes("#runner-down")) return null;
	if (request.source.includes("#compile-error")) {
		return { compile: { ok: false, output: "main.c:1:1: error: expected declaration" }, runs: [] };
	}
	return {
		compile: { ok: true, output: "" },
		runs: request.inputs.map((input) => runOnce(request.source, input, request.timeLimitMs)),
	};
}
