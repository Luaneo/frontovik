import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import type { CurrentUser } from "../shared/api.ts";
import type { Role } from "../shared/roles.ts";
import { getSessionUser, SESSION_COOKIE } from "./auth/session.ts";
import { forbidden, HttpError, unauthenticated } from "./http.ts";
import type { AppEnv } from "./types.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence in depth (the session cookie is already SameSite=Lax): refuse state-changing
 * requests whose Origin header names another site.
 */
export const originGuard = createMiddleware<AppEnv>(async (c, next) => {
	if (!SAFE_METHODS.has(c.req.method)) {
		const origin = c.req.header("Origin");
		if (origin && origin !== new URL(c.req.url).origin) {
			throw new HttpError(403, "forbidden", "Запрос с другого сайта отклонён");
		}
	}
	await next();
});

/** Resolves the session cookie to the signed-in user (or null) for every request. */
export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
	const token = getCookie(c, SESSION_COOKIE);
	c.set("user", token ? await getSessionUser(c.env.DB, token) : null);
	await next();
});

/** 401 when signed out, 403 when signed in with another role. Apply per route group. */
export function requireRole(...roles: Role[]) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const user = c.get("user");
		if (!user) throw unauthenticated();
		if (!roles.includes(user.role)) throw forbidden();
		await next();
	});
}

/** The signed-in user inside a handler behind requireRole(). */
export function currentUser(c: Context<AppEnv>): CurrentUser {
	const user = c.get("user");
	if (!user) throw unauthenticated();
	return user;
}
