import type { CurrentUser } from "../../shared/api.ts";
import type { Role } from "../../shared/roles.ts";

export const SESSION_COOKIE = "sid";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

interface SessionUserRow {
	id: string;
	login: string;
	full_name: string;
	role: Role;
}

/** Creates a session and returns the raw token for the cookie. Only its hash is stored. */
export async function createSession(
	db: D1Database,
	userId: string,
): Promise<{ token: string; expiresAt: Date }> {
	const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
	const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
	const now = new Date().toISOString();
	await db.batch([
		// Opportunistic cleanup of this user's expired sessions.
		db.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?").bind(userId, now),
		db
			.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
			.bind(await sha256Hex(token), userId, expiresAt.toISOString()),
	]);
	return { token, expiresAt };
}

/** Resolves a cookie token to its active, non-expired user, or null. */
export async function getSessionUser(db: D1Database, token: string): Promise<CurrentUser | null> {
	const row = await db
		.prepare(
			`SELECT u.id, u.login, u.full_name, u.role
			 FROM sessions s JOIN users u ON u.id = s.user_id
			 WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1`,
		)
		.bind(await sha256Hex(token), new Date().toISOString())
		.first<SessionUserRow>();
	return row ? { id: row.id, login: row.login, fullName: row.full_name, role: row.role } : null;
}

export async function deleteSession(db: D1Database, token: string): Promise<void> {
	await db
		.prepare("DELETE FROM sessions WHERE id = ?")
		.bind(await sha256Hex(token))
		.run();
}

async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
