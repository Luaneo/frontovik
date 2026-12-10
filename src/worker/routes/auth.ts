import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { MeResponse } from "../../shared/api.ts";
import type { Role } from "../../shared/roles.ts";
import { UNUSABLE_PASSWORD_HASH, verifyPassword } from "../auth/password.ts";
import { createSession, deleteSession, SESSION_COOKIE } from "../auth/session.ts";
import { HttpError, readJson } from "../http.ts";
import { currentUser } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

const loginSchema = z.object({
	login: z.string().trim().min(1).max(100),
	password: z.string().min(1).max(200),
});

interface LoginRow {
	id: string;
	login: string;
	full_name: string;
	role: Role;
	password_hash: string;
	is_active: number;
}

export const authRoutes = new Hono<AppEnv>()
	.post("/login", async (c) => {
		const { login, password } = await readJson(c, loginSchema);
		const row = await c.env.DB.prepare(
			"SELECT id, login, full_name, role, password_hash, is_active FROM users WHERE login = ?",
		)
			.bind(login)
			.first<LoginRow>();

		// Always run one PBKDF2 so unknown logins take as long as wrong passwords.
		const passwordOk = await verifyPassword(password, row?.password_hash ?? UNUSABLE_PASSWORD_HASH);
		if (!row || !passwordOk) {
			throw new HttpError(401, "invalid_credentials", "Неверный логин или пароль");
		}
		if (row.is_active !== 1) {
			throw new HttpError(403, "account_disabled", "Учётная запись отключена");
		}

		const { token, expiresAt } = await createSession(c.env.DB, row.id);
		setCookie(c, SESSION_COOKIE, token, {
			httpOnly: true,
			secure: new URL(c.req.url).protocol === "https:",
			sameSite: "Lax",
			path: "/",
			expires: expiresAt,
		});
		return c.json<MeResponse>({
			user: { id: row.id, login: row.login, fullName: row.full_name, role: row.role },
		});
	})
	.post("/logout", async (c) => {
		const token = getCookie(c, SESSION_COOKIE);
		if (token) await deleteSession(c.env.DB, token);
		deleteCookie(c, SESSION_COOKIE, { path: "/" });
		return c.body(null, 204);
	})
	.get("/me", (c) => c.json<MeResponse>({ user: currentUser(c) }));
