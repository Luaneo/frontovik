import { Hono } from "hono";
import { z } from "zod";
import type {
	ManagementResponse,
	ManagedUser,
	CsvPreviewResponse,
	CsvConfirmResponse,
	CsvDownloadResponse,
	CsvRow,
} from "../../shared/admin.ts";
import { MAX_CSV_BYTES } from "../../shared/admin.ts";
import type { CreatedResponse } from "../../shared/materials.ts";
import { ROLES } from "../../shared/roles.ts";
import { hashPassword } from "../auth/password.ts";
import { parseStudentCsv, csvCell } from "../csv.ts";
import { conflict, HttpError, notFound, readJson } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";
const bad = (message: string) => new HttpError(400, "bad_request", message);
const userSchema = z.object({
	login: z
		.string()
		.trim()
		.regex(/^[a-zA-Z0-9._-]{1,100}$/),
	fullName: z.string().trim().min(1).max(200),
	role: z.enum(ROLES),
	active: z.boolean(),
	password: z.string().min(8).max(200).optional(),
});
const ids = z
	.array(z.string().min(1))
	.max(500)
	.refine((a) => new Set(a).size === a.length);
const groupSchema = z.object({
	name: z.string().trim().min(1).max(200),
	studentIds: ids,
	teacherIds: ids,
	courseIds: ids,
});
async function exists(db: D1Database, table: "users" | "groups", id: string) {
	if (!(await db.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(id).first())) throw notFound();
}
async function write<T>(action: () => Promise<T>): Promise<T> {
	try {
		return await action();
	} catch (e) {
		const message = String(e);
		if (message.includes("last_admin"))
			throw conflict("Нельзя отключить или изменить роль последнего администратора");
		if (message.includes("UNIQUE constraint"))
			throw conflict("Логин или название группы уже существует; обновите предпросмотр импорта");
		throw e;
	}
}
interface ImportRow {
	id: string;
	rows_json: string;
	group_id: string;
	confirmed: number;
}
async function getImport(db: D1Database, id: string, admin: string): Promise<ImportRow> {
	const row = await db
		.prepare(
			"SELECT id,rows_json,group_id,confirmed FROM student_imports WHERE id=? AND admin_id=? AND expires_at>?",
		)
		.bind(id, admin, new Date().toISOString())
		.first<ImportRow>();
	if (!row) throw notFound("Импорт не найден или срок действия истёк");
	return row;
}
export const adminManagementRoutes = new Hono<AppEnv>()
	.use(requireRole("admin"))
	.get("/management", async (c) => {
		const db = c.env.DB;
		const [users, groups, students, teachers, courses, assignments] = await db.batch([
			db.prepare(
				"SELECT u.id,u.login,u.full_name AS fullName,u.role,u.is_active AS active,gs.group_id AS groupId FROM users u LEFT JOIN group_students gs ON gs.student_id=u.id ORDER BY u.full_name",
			),
			db.prepare("SELECT id,name FROM groups ORDER BY name"),
			db.prepare("SELECT group_id,student_id AS member_id FROM group_students"),
			db.prepare("SELECT group_id,teacher_id AS member_id FROM group_teachers"),
			db.prepare("SELECT id,title FROM courses ORDER BY title"),
			db.prepare("SELECT group_id,course_id AS member_id FROM group_courses"),
		]);
		/** The ids linked to a group in one of the group_* tables (students, teachers or courses). */
		const members = (result: typeof students, id: string) =>
			((result?.results as { group_id: string; member_id: string }[]) ?? [])
				.filter((r) => r.group_id === id)
				.map((r) => r.member_id);
		return c.json<ManagementResponse>({
			users: ((users?.results ?? []) as unknown as ManagedUser[]).map((u) => ({
				...u,
				active: Boolean(u.active),
			})),
			groups: ((groups?.results ?? []) as { id: string; name: string }[]).map((g) => ({
				...g,
				studentIds: members(students, g.id),
				teacherIds: members(teachers, g.id),
				courseIds: members(assignments, g.id),
			})),
			courses: (courses?.results ?? []) as { id: string; title: string }[],
		});
	})
	.post("/users", async (c) => {
		const data = await readJson(c, userSchema);
		if (!data.password) throw bad("Укажите пароль (не менее 8 символов)");
		const id = crypto.randomUUID(),
			hash = await hashPassword(data.password);
		await write(() =>
			c.env.DB.prepare(
				"INSERT INTO users(id,login,full_name,role,is_active,password_hash) VALUES(?,?,?,?,?,?)",
			)
				.bind(id, data.login, data.fullName, data.role, Number(data.active), hash)
				.run(),
		);
		return c.json<CreatedResponse>({ id }, 201);
	})
	.patch("/users/:id", async (c) => {
		const id = c.req.param("id"),
			data = await readJson(c, userSchema),
			db = c.env.DB;
		await exists(db, "users", id);
		if (
			data.role !== "teacher" &&
			(await db.prepare("SELECT id FROM courses WHERE owner_id=?").bind(id).first())
		)
			throw conflict("Сначала передайте курсы другому преподавателю");
		const statements = [
			db
				.prepare("UPDATE users SET login=?,full_name=?,role=?,is_active=? WHERE id=?")
				.bind(data.login, data.fullName, data.role, Number(data.active), id),
		];
		if (data.password)
			statements.push(
				db
					.prepare("UPDATE users SET password_hash=? WHERE id=?")
					.bind(await hashPassword(data.password), id),
			);
		if (data.role !== "student")
			statements.push(db.prepare("DELETE FROM group_students WHERE student_id=?").bind(id));
		if (data.role !== "teacher")
			statements.push(db.prepare("DELETE FROM group_teachers WHERE teacher_id=?").bind(id));
		if (!data.active || data.password)
			statements.push(db.prepare("DELETE FROM sessions WHERE user_id=?").bind(id));
		await write(() => db.batch(statements));
		return c.body(null, 204);
	})
	.post("/groups", async (c) => {
		const { name } = await readJson(c, z.object({ name: z.string().trim().min(1).max(200) }));
		const id = crypto.randomUUID();
		await write(() =>
			c.env.DB.prepare("INSERT INTO groups(id,name) VALUES(?,?)").bind(id, name).run(),
		);
		return c.json<CreatedResponse>({ id }, 201);
	})
	.put("/groups/:id", async (c) => {
		const id = c.req.param("id"),
			data = await readJson(c, groupSchema),
			db = c.env.DB;
		await exists(db, "groups", id);
		// The ids are distinct (see `ids`), so each list is valid when every id is found.
		const activeUsers = (role: "student" | "teacher", userIds: string[]) =>
			db
				.prepare(
					"SELECT count(*) AS found FROM users WHERE role=? AND is_active=1 AND id IN (SELECT value FROM json_each(?))",
				)
				.bind(role, JSON.stringify(userIds));
		const [students, teachers, courses] = await db.batch<{ found: number }>([
			activeUsers("student", data.studentIds),
			activeUsers("teacher", data.teacherIds),
			db
				.prepare(
					"SELECT count(*) AS found FROM courses WHERE id IN (SELECT value FROM json_each(?))",
				)
				.bind(JSON.stringify(data.courseIds)),
		]);
		const found = (result: typeof students) => result?.results[0]?.found ?? 0;
		if (found(students) !== data.studentIds.length || found(teachers) !== data.teacherIds.length)
			throw bad("Участник не найден, отключён или имеет другую роль");
		if (found(courses) !== data.courseIds.length) throw notFound("Курс не найден");
		const statements = [
			db.prepare("UPDATE groups SET name=? WHERE id=?").bind(data.name, id),
			db.prepare("DELETE FROM group_students WHERE group_id=?").bind(id),
			db.prepare("DELETE FROM group_teachers WHERE group_id=?").bind(id),
			db.prepare("DELETE FROM group_courses WHERE group_id=?").bind(id),
		];
		for (const student of data.studentIds) {
			statements.push(
				db.prepare("DELETE FROM group_students WHERE student_id=?").bind(student),
				db.prepare("INSERT INTO group_students(group_id,student_id) VALUES(?,?)").bind(id, student),
			);
		}
		for (const teacher of data.teacherIds)
			statements.push(
				db.prepare("INSERT INTO group_teachers(group_id,teacher_id) VALUES(?,?)").bind(id, teacher),
			);
		for (const course of data.courseIds)
			statements.push(
				db.prepare("INSERT INTO group_courses(group_id,course_id) VALUES(?,?)").bind(id, course),
			);
		await write(() => db.batch(statements));
		return c.body(null, 204);
	})
	.post("/groups/:id/import/preview", async (c) => {
		const db = c.env.DB,
			group = c.req.param("id");
		await exists(db, "groups", group);
		const { csv } = await readJson(c, z.object({ csv: z.string().max(MAX_CSV_BYTES) }));
		const rows = parseStudentCsv(csv);
		const existing = await db.prepare("SELECT login FROM users").all<{ login: string }>();
		const logins = new Set(existing.results.map((u) => u.login.toLowerCase()));
		for (const row of rows)
			if (logins.has(row.login.toLowerCase())) row.errors.push("Учётная запись уже существует");
		const id = crypto.randomUUID(),
			valid = rows.every((r) => !r.errors.length);
		await db
			.prepare("DELETE FROM student_imports WHERE expires_at<=?")
			.bind(new Date().toISOString())
			.run();
		if (valid)
			await db
				.prepare(
					"INSERT INTO student_imports(id,admin_id,group_id,rows_json,expires_at) VALUES(?,?,?,?,?)",
				)
				.bind(
					id,
					currentUser(c).id,
					group,
					JSON.stringify(rows),
					new Date(Date.now() + 3600000).toISOString(),
				)
				.run();
		return c.json<CsvPreviewResponse>({ id, rows, valid });
	})
	.post("/imports/:id/confirm", async (c) => {
		const db = c.env.DB,
			importId = c.req.param("id"),
			record = await getImport(db, importId, currentUser(c).id);
		if (record.confirmed) throw conflict("Импорт уже подтверждён");
		const rows = JSON.parse(record.rows_json) as CsvRow[],
			statements: D1PreparedStatement[] = [],
			credentials = ["login;fullName;password"];
		for (const row of rows) {
			const id = crypto.randomUUID(),
				password = crypto.randomUUID().replaceAll("-", "").slice(0, 20);
			const hash = await hashPassword(password);
			statements.push(
				db
					.prepare(
						"INSERT INTO users(id,login,full_name,role,password_hash) SELECT ?,?,?,'student',? WHERE EXISTS(SELECT 1 FROM student_imports WHERE id=? AND confirmed=0)",
					)
					.bind(id, row.login, row.fullName, hash, importId),
				db
					.prepare(
						"INSERT INTO group_students(group_id,student_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM student_imports WHERE id=? AND confirmed=0)",
					)
					.bind(record.group_id, id, importId),
			);
			credentials.push([row.login, row.fullName, password].map(csvCell).join(";"));
		}
		statements.push(
			db
				.prepare(
					"UPDATE student_imports SET confirmed=1,passwords_csv=? WHERE id=? AND confirmed=0",
				)
				.bind("\uFEFF" + credentials.join("\r\n"), importId),
		);
		const results = await write(() => db.batch(statements));
		if (results.at(-1)?.meta.changes !== 1) throw conflict("Импорт уже подтверждён");
		return c.json<CsvConfirmResponse>({ id: importId, created: rows.length });
	})
	.post("/imports/:id/download", async (c) => {
		const result = await c.env.DB.prepare(
			"DELETE FROM student_imports WHERE id=? AND admin_id=? AND confirmed=1 AND expires_at>? RETURNING passwords_csv",
		)
			.bind(c.req.param("id"), currentUser(c).id, new Date().toISOString())
			.first<{ passwords_csv: string }>();
		if (!result) throw notFound("Пароли уже скачаны или срок действия импорта истёк");
		c.header("Cache-Control", "no-store");
		return c.json<CsvDownloadResponse>({ csv: result.passwords_csv });
	});
