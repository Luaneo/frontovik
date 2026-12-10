/**
 * Course authoring (ticket #3): a teacher edits only the courses they own. Every handler resolves
 * the course/module/item from the URL through access.ts and answers 404 when it isn't theirs.
 */
import { Hono } from "hono";
import { z } from "zod";
import {
	type AuthoringGroup,
	type CourseAuthoringResponse,
	type CreateCourseResponse,
	type CreatedResponse,
	MAX_FILE_BYTES,
	type MaterialEditorResponse,
	type MoveDirection,
	type UploadFileResponse,
} from "../../shared/materials.ts";
import { teacherOwnedItem, teacherOwnedModule, teacherOwnsCourse } from "../access.ts";
import { loadCourseOutline, toCourseSummary } from "../db/outline.ts";
import {
	deleteFileBytes,
	type FileRow,
	listItemFiles,
	normalizeContentType,
	putFileBytes,
	toMaterialFile,
} from "../files.ts";
import { conflict, HttpError, notFound, readJson } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

const title = z.string().trim().min(1).max(200);
const courseBody = z.object({ title, description: z.string().trim().max(2000) });
const titleBody = z.object({ title });
const moveBody = z.object({ direction: z.enum(["up", "down"]) });
const itemBody = z
	.object({ title: title.optional(), published: z.boolean().optional() })
	.refine((body) => body.title !== undefined || body.published !== undefined, {
		error: "Нечего сохранять",
	});
const materialBody = z.object({ title, body: z.string().max(200_000), published: z.boolean() });
const groupsBody = z.object({ groupIds: z.array(z.string()).max(200) });

const STUDIED_MESSAGE =
	"Студенты уже занимались по этому материалу, поэтому удалить его нельзя. Снимите его с публикации.";

export async function ownedCourse(
	db: D1Database,
	teacherId: string,
	courseId: string,
): Promise<void> {
	if (!(await teacherOwnsCourse(db, teacherId, courseId))) throw notFound("Курс не найден");
}

export async function ownedModule(db: D1Database, teacherId: string, moduleId: string) {
	const module = await teacherOwnedModule(db, teacherId, moduleId);
	if (!module) throw notFound("Модуль не найден");
	return module;
}

export async function ownedItem(db: D1Database, teacherId: string, itemId: string) {
	const item = await teacherOwnedItem(db, teacherId, itemId);
	if (!item) throw notFound("Элемент курса не найден");
	return item;
}

async function ownedMaterial(db: D1Database, teacherId: string, itemId: string) {
	const item = await ownedItem(db, teacherId, itemId);
	if (item.kind !== "material") throw notFound("Материал не найден");
	return item;
}

/** Inserts a new draft item at the end of a module. Students see it only once it's published. */
export function insertDraftItem(
	db: D1Database,
	id: string,
	moduleId: string,
	kind: "material" | "test",
	itemTitle: string,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO items (id, module_id, kind, title, position, published)
			 VALUES (?1, ?2, ?3, ?4, COALESCE((SELECT MAX(position) FROM items WHERE module_id = ?2), 0) + 1, 0)`,
		)
		.bind(id, moduleId, kind, itemTitle);
}

/** A test can be published only with at least one question; answers 400 otherwise. */
export async function assertTestHasQuestions(db: D1Database, itemId: string): Promise<void> {
	const row = await db
		.prepare("SELECT 1 AS found FROM test_questions WHERE item_id = ? LIMIT 1")
		.bind(itemId)
		.first();
	if (!row) throw new HttpError(400, "bad_request", EMPTY_TEST_MESSAGE);
}

export const EMPTY_TEST_MESSAGE = "Добавьте в тест хотя бы один вопрос, чтобы опубликовать его.";

/** Swaps a module or item with its neighbour, then renumbers the siblings 1..n. */
async function move(
	db: D1Database,
	table: "modules" | "items",
	parentId: string,
	id: string,
	direction: MoveDirection,
): Promise<void> {
	const parentColumn = table === "modules" ? "course_id" : "module_id";
	const { results } = await db
		.prepare(`SELECT id FROM ${table} WHERE ${parentColumn} = ? ORDER BY position, id`)
		.bind(parentId)
		.all<{ id: string }>();
	const ids = results.map((row) => row.id);
	const from = ids.indexOf(id);
	const to = direction === "up" ? from - 1 : from + 1;
	if (from < 0 || to < 0 || to >= ids.length) return; // already first/last: nothing to do
	[ids[from], ids[to]] = [ids[to]!, ids[from]!];
	await db.batch(
		ids.map((rowId, index) =>
			db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(index + 1, rowId),
		),
	);
}

export const teacherAuthoringRoutes = new Hono<AppEnv>()
	.use(requireRole("teacher"))

	// ---- courses ------------------------------------------------------------------------------
	.post("/courses", async (c) => {
		const body = await readJson(c, courseBody);
		const id = crypto.randomUUID();
		await c.env.DB.prepare(
			"INSERT INTO courses (id, title, description, owner_id) VALUES (?, ?, ?, ?)",
		)
			.bind(id, body.title, body.description, currentUser(c).id)
			.run();
		return c.json<CreateCourseResponse>(
			{ course: toCourseSummary({ id, title: body.title, description: body.description }) },
			201,
		);
	})
	.patch("/courses/:courseId", async (c) => {
		const courseId = c.req.param("courseId");
		await ownedCourse(c.env.DB, currentUser(c).id, courseId);
		const body = await readJson(c, courseBody);
		await c.env.DB.prepare("UPDATE courses SET title = ?, description = ? WHERE id = ?")
			.bind(body.title, body.description, courseId)
			.run();
		return c.body(null, 204);
	})
	.get("/courses/:courseId/authoring", async (c) => {
		const user = currentUser(c);
		const courseId = c.req.param("courseId");
		await ownedCourse(c.env.DB, user.id, courseId);
		const [course, groups] = await Promise.all([
			loadCourseOutline(c.env.DB, courseId, { publishedOnly: false }),
			c.env.DB.prepare(
				`SELECT g.id, g.name,
					EXISTS (SELECT 1 FROM group_courses gc WHERE gc.group_id = g.id AND gc.course_id = ?1)
						AS assigned
				 FROM groups g JOIN group_teachers gt ON gt.group_id = g.id
				 WHERE gt.teacher_id = ?2 ORDER BY g.name`,
			)
				.bind(courseId, user.id)
				.all<{ id: string; name: string; assigned: number }>(),
		]);
		if (!course) throw notFound("Курс не найден");
		return c.json<CourseAuthoringResponse>({
			course,
			groups: groups.results.map((group): AuthoringGroup => ({
				id: group.id,
				name: group.name,
				assigned: !!group.assigned,
			})),
		});
	})
	.put("/courses/:courseId/groups", async (c) => {
		const user = currentUser(c);
		const courseId = c.req.param("courseId");
		const db = c.env.DB;
		await ownedCourse(db, user.id, courseId);
		const wanted = new Set((await readJson(c, groupsBody)).groupIds);
		const { results } = await db
			.prepare("SELECT group_id FROM group_teachers WHERE teacher_id = ?")
			.bind(user.id)
			.all<{ group_id: string }>();
		const mine = results.map((row) => row.group_id);
		// Only the teacher's own groups can be (un)assigned; other groups' assignments stay as they are.
		if ([...wanted].some((id) => !mine.includes(id))) throw notFound("Группа не найдена");
		if (mine.length > 0) {
			await db.batch(
				mine.map((groupId) =>
					wanted.has(groupId)
						? db
								.prepare("INSERT OR IGNORE INTO group_courses (group_id, course_id) VALUES (?, ?)")
								.bind(groupId, courseId)
						: db
								.prepare("DELETE FROM group_courses WHERE group_id = ? AND course_id = ?")
								.bind(groupId, courseId),
				),
			);
		}
		return c.body(null, 204);
	})

	// ---- modules ------------------------------------------------------------------------------
	.post("/courses/:courseId/modules", async (c) => {
		const courseId = c.req.param("courseId");
		await ownedCourse(c.env.DB, currentUser(c).id, courseId);
		const body = await readJson(c, titleBody);
		const id = crypto.randomUUID();
		await c.env.DB.prepare(
			`INSERT INTO modules (id, course_id, title, position)
			 VALUES (?1, ?2, ?3, COALESCE((SELECT MAX(position) FROM modules WHERE course_id = ?2), 0) + 1)`,
		)
			.bind(id, courseId, body.title)
			.run();
		return c.json<CreatedResponse>({ id }, 201);
	})
	.patch("/modules/:moduleId", async (c) => {
		const moduleId = c.req.param("moduleId");
		await ownedModule(c.env.DB, currentUser(c).id, moduleId);
		const body = await readJson(c, titleBody);
		await c.env.DB.prepare("UPDATE modules SET title = ? WHERE id = ?")
			.bind(body.title, moduleId)
			.run();
		return c.body(null, 204);
	})
	.post("/modules/:moduleId/move", async (c) => {
		const moduleId = c.req.param("moduleId");
		const module = await ownedModule(c.env.DB, currentUser(c).id, moduleId);
		const { direction } = await readJson(c, moveBody);
		await move(c.env.DB, "modules", module.courseId, moduleId, direction);
		return c.body(null, 204);
	})
	.delete("/modules/:moduleId", async (c) => {
		const moduleId = c.req.param("moduleId");
		const db = c.env.DB;
		await ownedModule(db, currentUser(c).id, moduleId);
		const [activity, files] = await db.batch([
			db.prepare("SELECT 1 AS found FROM events WHERE module_id = ? LIMIT 1").bind(moduleId),
			db
				.prepare(
					`SELECT f.id FROM material_files f JOIN items i ON i.id = f.item_id
					 WHERE i.module_id = ?`,
				)
				.bind(moduleId),
		]);
		if (activity?.results.length) throw conflict(STUDIED_MESSAGE);
		await db.prepare("DELETE FROM modules WHERE id = ?").bind(moduleId).run();
		await deleteFileBytes(
			c.env,
			((files?.results ?? []) as { id: string }[]).map((row) => row.id),
		);
		return c.body(null, 204);
	})

	// ---- items (materials now, tests from ticket #4) -------------------------------------------
	.post("/modules/:moduleId/materials", async (c) => {
		const moduleId = c.req.param("moduleId");
		const db = c.env.DB;
		await ownedModule(db, currentUser(c).id, moduleId);
		const body = await readJson(c, titleBody);
		const id = crypto.randomUUID();
		await db.batch([
			insertDraftItem(db, id, moduleId, "material", body.title),
			db.prepare("INSERT INTO materials (item_id) VALUES (?)").bind(id),
		]);
		return c.json<CreatedResponse>({ id }, 201);
	})
	.patch("/items/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const item = await ownedItem(c.env.DB, currentUser(c).id, itemId);
		const body = await readJson(c, itemBody);
		if (body.published && item.kind === "test") await assertTestHasQuestions(c.env.DB, itemId);
		await c.env.DB.prepare(
			"UPDATE items SET title = COALESCE(?, title), published = COALESCE(?, published) WHERE id = ?",
		)
			.bind(
				body.title ?? null,
				body.published === undefined ? null : Number(body.published),
				itemId,
			)
			.run();
		return c.body(null, 204);
	})
	.post("/items/:itemId/move", async (c) => {
		const itemId = c.req.param("itemId");
		const item = await ownedItem(c.env.DB, currentUser(c).id, itemId);
		const { direction } = await readJson(c, moveBody);
		await move(c.env.DB, "items", item.moduleId, itemId, direction);
		return c.body(null, 204);
	})
	.delete("/items/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		await ownedItem(db, currentUser(c).id, itemId);
		const activity = await db
			.prepare("SELECT 1 AS found FROM events WHERE item_id = ? LIMIT 1")
			.bind(itemId)
			.first();
		if (activity) throw conflict(STUDIED_MESSAGE);
		const files = await listItemFiles(db, itemId);
		await db.prepare("DELETE FROM items WHERE id = ?").bind(itemId).run();
		await deleteFileBytes(
			c.env,
			files.map((file) => file.id),
		);
		return c.body(null, 204);
	})

	// ---- material content and files ------------------------------------------------------------
	.get("/materials/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const item = await ownedMaterial(db, currentUser(c).id, itemId);
		const [row, files] = await Promise.all([
			db
				.prepare(
					`SELECT i.title, i.published, COALESCE(m.body, '') AS body FROM items i
					 LEFT JOIN materials m ON m.item_id = i.id WHERE i.id = ?`,
				)
				.bind(itemId)
				.first<{ title: string; published: number; body: string }>(),
			listItemFiles(db, itemId),
		]);
		if (!row) throw notFound("Материал не найден");
		return c.json<MaterialEditorResponse>({
			material: {
				id: itemId,
				courseId: item.courseId,
				moduleId: item.moduleId,
				title: row.title,
				body: row.body,
				published: row.published === 1,
				files: files.map(toMaterialFile),
			},
		});
	})
	.put("/materials/:itemId", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		await ownedMaterial(db, currentUser(c).id, itemId);
		const body = await readJson(c, materialBody);
		await db.batch([
			db
				.prepare("UPDATE items SET title = ?, published = ? WHERE id = ?")
				.bind(body.title, Number(body.published), itemId),
			db
				.prepare(
					`INSERT INTO materials (item_id, body, updated_at) VALUES (?1, ?2, ?3)
					 ON CONFLICT (item_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
				)
				.bind(itemId, body.body, new Date().toISOString()),
		]);
		return c.body(null, 204);
	})
	/**
	 * Upload one file as the raw request body. Headers: Content-Type (the file's type) and
	 * X-File-Name (the file name, URI-encoded so non-Latin names survive).
	 */
	.post("/materials/:itemId/files", async (c) => {
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		await ownedMaterial(db, currentUser(c).id, itemId);
		const tooLarge = () =>
			new HttpError(413, "payload_too_large", "Файл больше 10 МБ, загрузите файл поменьше");
		if (Number(c.req.header("Content-Length") ?? "0") > MAX_FILE_BYTES) throw tooLarge();

		let name: string;
		try {
			name = decodeURIComponent(c.req.header("X-File-Name") ?? "").trim();
		} catch {
			name = "";
		}
		// No path separators or control characters in a name that ends up in a header.
		name = [...name]
			.map((ch) => (ch === "/" || ch === "\\" || ch < " " ? "_" : ch))
			.join("")
			.slice(0, 200);
		if (!name) throw new HttpError(400, "bad_request", "Не указано имя файла");

		const bytes = await c.req.arrayBuffer();
		if (bytes.byteLength > MAX_FILE_BYTES) throw tooLarge();
		if (bytes.byteLength === 0) throw new HttpError(400, "bad_request", "Файл пустой");

		const row: FileRow = {
			id: crypto.randomUUID(),
			item_id: itemId,
			name,
			content_type: normalizeContentType(c.req.header("Content-Type")),
			size: bytes.byteLength,
		};
		// Bytes first: a row without bytes would be a broken link, bytes without a row are unreachable.
		await putFileBytes(c.env, row.id, bytes);
		await db
			.prepare(
				"INSERT INTO material_files (id, item_id, name, content_type, size) VALUES (?, ?, ?, ?, ?)",
			)
			.bind(row.id, row.item_id, row.name, row.content_type, row.size)
			.run();
		return c.json<UploadFileResponse>({ file: toMaterialFile(row) }, 201);
	})
	.delete("/files/:fileId", async (c) => {
		const fileId = c.req.param("fileId");
		const db = c.env.DB;
		const file = await db
			.prepare("SELECT item_id FROM material_files WHERE id = ?")
			.bind(fileId)
			.first<{ item_id: string }>();
		if (!file || !(await teacherOwnedItem(db, currentUser(c).id, file.item_id))) {
			throw notFound("Файл не найден");
		}
		await db.prepare("DELETE FROM material_files WHERE id = ?").bind(fileId).run();
		await deleteFileBytes(c.env, [fileId]);
		return c.body(null, 204);
	});
