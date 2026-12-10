import { env, exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { Role } from "../src/shared/roles.ts";
import { hashPassword } from "../src/worker/auth/password.ts";
import { DEMO_USERS } from "../src/worker/db/seed-data.ts";

const ORIGIN = "http://lms.test";

export interface RequestOptions {
	method?: string;
	body?: unknown;
	/** Raw JSON text, for malformed-body tests. */
	rawBody?: string;
	cookie?: string;
	headers?: Record<string, string>;
}

/** Sends a request to the Worker's API (path is relative to /api). */
export function apiRequest(path: string, options: RequestOptions = {}): Promise<Response> {
	const headers = new Headers(options.headers);
	if (options.cookie) headers.set("Cookie", options.cookie);
	const body =
		options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
	if (body !== undefined) headers.set("Content-Type", "application/json");
	return exports.default.fetch(
		new Request(`${ORIGIN}/api${path}`, {
			method: options.method ?? (body === undefined ? "GET" : "POST"),
			headers,
			body,
		}),
	);
}

/** Signs in and returns the Cookie header value for later requests. */
export async function signIn(login: string, password: string): Promise<string> {
	const response = await apiRequest("/auth/login", { body: { login, password } });
	if (response.status !== 200) {
		throw new Error(`signIn(${login}) failed: ${response.status} ${await response.text()}`);
	}
	const match = /(?:^|,\s*)sid=([^;]+)/.exec(response.headers.get("Set-Cookie") ?? "");
	if (!match?.[1]) throw new Error("signIn: no session cookie in response");
	return `sid=${match[1]}`;
}

/** Signs in as the seeded demo user with the given login. */
export function signInDemo(login: (typeof DEMO_USERS)[number]["login"]): Promise<string> {
	const user = DEMO_USERS.find((candidate) => candidate.login === login);
	if (!user) throw new Error(`Unknown demo login ${login}`);
	return signIn(user.login, user.password);
}

/** Inserts an extra user for a test. Password is "password1". */
export async function createUser(id: string, role: Role, options: { active?: boolean } = {}) {
	await env.DB.prepare(
		"INSERT INTO users (id, login, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(
			id,
			id,
			`Test ${id}`,
			role,
			await hashPassword("password1"),
			options.active === false ? 0 : 1,
		)
		.run();
	return { id, login: id, password: "password1" };
}

/** The response's JSON body, after checking its status (the body is shown when it differs). */
export async function json<T>(response: Response, status = 200): Promise<T> {
	expect(response.status, await response.clone().text()).toBe(status);
	return (await response.json()) as T;
}
