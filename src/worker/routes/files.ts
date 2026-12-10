/**
 * Downloads of files attached to materials, for every signed-in role. Access is checked on each
 * request (see userCanDownloadFile), so a file is never reachable by a guessable public URL.
 */
import { Hono } from "hono";
import { isInlineImage } from "../../shared/materials.ts";
import { userCanDownloadFile } from "../access.ts";
import { readFileBytes } from "../files.ts";
import { notFound } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

/** The trailing name segment is cosmetic (readable links); only the id decides. */
async function download(c: import("hono").Context<AppEnv>) {
	const user = currentUser(c);
	const fileId = c.req.param("fileId") ?? "";
	const db = c.env.DB;
	const file = await db
		.prepare(
			`SELECT f.item_id, f.name, f.content_type, f.size, m.course_id FROM material_files f
			 JOIN items i ON i.id = f.item_id JOIN modules m ON m.id = i.module_id
			 WHERE f.id = ?`,
		)
		.bind(fileId)
		.first<{
			item_id: string;
			name: string;
			content_type: string;
			size: number;
			course_id: string;
		}>();
	if (!file || !(await userCanDownloadFile(db, user, file.item_id, file.course_id))) {
		throw notFound("Файл не найден");
	}
	const bytes = await readFileBytes(c.env, fileId);
	if (!bytes) throw notFound("Файл не найден");

	const disposition = isInlineImage(file.content_type) ? "inline" : "attachment";
	return new Response(bytes, {
		headers: {
			"Content-Type": file.content_type,
			"Content-Length": String(file.size),
			"Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
			// Uploaded content must never run as our site: no sniffing, no scripts, own origin.
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy":
				"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
			// Access can be revoked (course unassigned), so browsers may keep it only briefly.
			"Cache-Control": "private, max-age=300",
		},
	});
}

export const fileRoutes = new Hono<AppEnv>()
	.use(requireRole("student", "teacher", "admin"))
	.get("/:fileId", download)
	.get("/:fileId/:name", download);
