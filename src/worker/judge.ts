/**
 * The ONLY code that talks to the code runner (judge/, ticket #13). Where the runner is:
 * - JUDGE_MODE = "fake": an in-process stand-in for tests (judge-fake.ts);
 * - JUDGE_URL: a runner reached over HTTP, with `Authorization: Bearer JUDGE_TOKEN` when set
 *   (local dev: `pnpm judge:dev`; or a self-hosted runner);
 * - JUDGE_CONTAINER = "1": the JudgeContainer Durable Object, in a build that includes the
 *   container (see cloudflare.config.ts).
 * With none of them, or when the runner fails, the request answers 503.
 */
import type { Context } from "hono";
import type { CodeTest, RunnerRequest, RunnerResponse } from "../shared/code.ts";
import { fakeRun } from "./judge-fake.ts";
import { HttpError } from "./http.ts";
import type { AppEnv } from "./types.ts";

export const JUDGE_UNAVAILABLE =
	"Проверка программ сейчас недоступна. Попробуйте ещё раз через минуту.";

/** A runner call never waits longer than this (a cold start plus a slow compile and tests). */
const RUNNER_TIMEOUT_MS = 120_000;
/** Instances the container pool spreads requests over. */
const CONTAINER_POOL = 3;
/** One trial run per user at a time; a crashed request frees the lock after this. */
const LOCK_MS = 150_000;

export interface JudgeTarget {
	env: Env;
	/** `ctx.exports` of the request: holds the JudgeContainer namespace when it is configured. */
	exports: unknown;
}

/** The runner's whereabouts for this request. */
export function judgeTarget(c: Context<AppEnv>): JudgeTarget {
	let exports: unknown = null;
	try {
		exports = c.executionCtx.exports;
	} catch {
		// No execution context (e.g. app.request() in a test): no container either.
	}
	return { env: c.env, exports };
}

/** The JudgeContainer namespace, in a build that includes the container (JUDGE_CONTAINER). */
function containerNamespace(target: JudgeTarget): DurableObjectNamespace | null {
	if (target.env.JUDGE_CONTAINER !== "1") return null;
	const exports = target.exports as { JudgeContainer?: DurableObjectNamespace } | null | undefined;
	return exports?.JudgeContainer ?? null;
}

export const JUDGE_NOT_CONFIGURED = "Проверка программ не настроена на этом сервере.";

/** Whether this deployment has a runner at all (it may still be down right now). */
export function judgeConfigured(target: JudgeTarget): boolean {
	const { env } = target;
	return env.JUDGE_MODE === "fake" || Boolean(env.JUDGE_URL) || env.JUDGE_CONTAINER === "1";
}

/** Inputs end with a newline, as when typed: some readers wait for it. */
export function runnerInputs(tests: readonly CodeTest[]): string[] {
	return tests.map((test) =>
		test.input === "" || test.input.endsWith("\n") ? test.input : `${test.input}\n`,
	);
}

/** Compiles and runs a program on the inputs. Throws a 503 HttpError when no runner answers. */
export async function runCode(
	target: JudgeTarget,
	request: RunnerRequest,
): Promise<RunnerResponse> {
	const { env } = target;
	if (env.JUDGE_MODE === "fake") {
		const faked = fakeRun(request);
		if (!faked) throw new HttpError(503, "unavailable", JUDGE_UNAVAILABLE);
		return faked;
	}
	const init: RequestInit = {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(env.JUDGE_TOKEN ? { authorization: `Bearer ${env.JUDGE_TOKEN}` } : {}),
		},
		body: JSON.stringify(request),
		signal: AbortSignal.timeout(RUNNER_TIMEOUT_MS),
	};
	let response: Response;
	try {
		if (env.JUDGE_URL) {
			response = await fetch(`${env.JUDGE_URL.replace(/\/$/, "")}/run`, init);
		} else {
			const namespace = containerNamespace(target);
			if (!namespace) {
				throw new HttpError(503, "unavailable", JUDGE_NOT_CONFIGURED);
			}
			const instance = namespace.getByName(`judge-${Math.floor(Math.random() * CONTAINER_POOL)}`);
			response = await instance.fetch("http://judge/run", init);
		}
	} catch (error) {
		if (error instanceof HttpError) throw error;
		console.error("judge: runner unreachable", error);
		throw new HttpError(503, "unavailable", JUDGE_UNAVAILABLE);
	}
	if (!response.ok) {
		console.error("judge: runner answered", response.status, await response.text());
		throw new HttpError(503, "unavailable", JUDGE_UNAVAILABLE);
	}
	return response.json<RunnerResponse>();
}

/**
 * Runs `fn` while holding the user's trial-run lock; a second run while one is going is a 429.
 * The lock expires on its own, so a request that died never blocks the user for long.
 */
export async function withRunLock<T>(db: D1Database, userId: string, fn: () => Promise<T>) {
	const now = Date.now();
	const expiresAt = new Date(now + LOCK_MS).toISOString();
	const taken = await db
		.prepare(
			`INSERT INTO judge_locks (user_id, expires_at) VALUES (?1, ?2)
			 ON CONFLICT (user_id) DO UPDATE SET expires_at = excluded.expires_at
			 WHERE judge_locks.expires_at < ?3`,
		)
		.bind(userId, expiresAt, new Date(now).toISOString())
		.run();
	if (taken.meta.changes === 0) {
		throw new HttpError(
			429,
			"too_many_requests",
			"Предыдущий запуск ещё идёт. Дождитесь его результата.",
		);
	}
	try {
		return await fn();
	} finally {
		await db
			.prepare("DELETE FROM judge_locks WHERE user_id = ? AND expires_at = ?")
			.bind(userId, expiresAt)
			.run();
	}
}
