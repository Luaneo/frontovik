import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import type { ApiErrorBody, MeResponse } from "../src/shared/api.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";

async function errorCode(response: Response): Promise<string> {
	return ((await response.json()) as ApiErrorBody).error.code;
}

describe("sign in", () => {
	it("returns the user and sets an HttpOnly, SameSite=Lax session cookie", async () => {
		const response = await apiRequest("/auth/login", {
			body: { login: "student1", password: "student123" },
		});
		expect(response.status).toBe(200);
		const { user } = (await response.json()) as MeResponse;
		expect(user).toEqual({
			id: "usr_student1",
			login: "student1",
			fullName: "Петров Алексей",
			role: "student",
		});
		const cookie = response.headers.get("Set-Cookie") ?? "";
		expect(cookie).toMatch(/^sid=/);
		expect(cookie).toMatch(/HttpOnly/i);
		expect(cookie).toMatch(/SameSite=Lax/i);
	});

	it("treats the login case-insensitively", async () => {
		await expect(signIn("Teacher", "teacher123")).resolves.toMatch(/^sid=/);
	});

	it("rejects a wrong password and an unknown login with the same error", async () => {
		const wrongPassword = await apiRequest("/auth/login", {
			body: { login: "admin", password: "nope" },
		});
		const unknownLogin = await apiRequest("/auth/login", {
			body: { login: "ghost", password: "nope" },
		});
		expect(wrongPassword.status).toBe(401);
		expect(unknownLogin.status).toBe(401);
		expect(await errorCode(wrongPassword)).toBe("invalid_credentials");
		expect(await errorCode(unknownLogin)).toBe("invalid_credentials");
	});

	it("refuses a deactivated account", async () => {
		const user = await createUser("usr_disabled", "student", { active: false });
		const response = await apiRequest("/auth/login", {
			body: { login: user.login, password: user.password },
		});
		expect(response.status).toBe(403);
		expect(await errorCode(response)).toBe("account_disabled");
	});

	it("rejects malformed and incomplete bodies with 400", async () => {
		const malformed = await apiRequest("/auth/login", { rawBody: "{not json" });
		const incomplete = await apiRequest("/auth/login", { body: { login: "admin" } });
		expect(malformed.status).toBe(400);
		expect(incomplete.status).toBe(400);
	});
});

describe("session", () => {
	it("/auth/me returns the signed-in user", async () => {
		const cookie = await signInDemo("teacher");
		const response = await apiRequest("/auth/me", { cookie });
		expect(response.status).toBe(200);
		expect(((await response.json()) as MeResponse).user.role).toBe("teacher");
	});

	it("/auth/me returns 401 without a session or with a bogus one", async () => {
		expect((await apiRequest("/auth/me")).status).toBe(401);
		expect((await apiRequest("/auth/me", { cookie: "sid=forged" })).status).toBe(401);
	});

	it("logout ends the session server-side", async () => {
		const cookie = await signInDemo("student2");
		const logout = await apiRequest("/auth/logout", { body: {}, cookie });
		expect(logout.status).toBe(204);
		expect((await apiRequest("/auth/me", { cookie })).status).toBe(401);
	});

	it("an expired session is rejected", async () => {
		const cookie = await signInDemo("admin");
		await env.DB.prepare("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z'").run();
		expect((await apiRequest("/auth/me", { cookie })).status).toBe(401);
	});

	it("a user deactivated mid-session loses access", async () => {
		const user = await createUser("usr_soon_disabled", "student");
		const cookie = await signIn(user.login, user.password);
		await env.DB.prepare("UPDATE users SET is_active = 0 WHERE id = ?").bind(user.id).run();
		expect((await apiRequest("/auth/me", { cookie })).status).toBe(401);
	});

	it("stores only a hash of the session token", async () => {
		const cookie = await signInDemo("student1");
		const token = cookie.slice("sid=".length);
		const row = await env.DB.prepare("SELECT count(*) AS n FROM sessions WHERE id = ?")
			.bind(token)
			.first<{ n: number }>();
		expect(row?.n).toBe(0);
	});
});

describe("CSRF guard", () => {
	it("refuses state-changing requests from another origin", async () => {
		const response = await apiRequest("/auth/login", {
			body: { login: "admin", password: "admin123" },
			headers: { Origin: "https://evil.example" },
		});
		expect(response.status).toBe(403);
	});

	it("allows same-origin requests", async () => {
		const response = await apiRequest("/auth/login", {
			body: { login: "admin", password: "admin123" },
			headers: { Origin: "http://lms.test" },
		});
		expect(response.status).toBe(200);
	});
});
