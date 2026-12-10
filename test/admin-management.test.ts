import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type {
	CsvConfirmResponse,
	CsvDownloadResponse,
	CsvPreviewResponse,
} from "../src/shared/admin.ts";
import { recordEvent, listEvents } from "../src/worker/events.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";
let admin: string;
beforeAll(async () => {
	admin = await signInDemo("admin");
});
const userBody = {
	login: "managed_student",
	fullName: "Новый Студент",
	role: "student",
	active: true,
	password: "password123",
};
describe("admin management authorization", () => {
	const paths: [[string, string], ...[string, string][]] = [
		["/management", "GET"],
		["/users", "POST"],
		["/users/usr_student1", "PATCH"],
		["/groups", "POST"],
		["/groups/grp_ivt101", "PUT"],
		["/groups/grp_ivt101/import/preview", "POST"],
		["/imports/missing/confirm", "POST"],
		["/imports/missing/download", "POST"],
	];
	it("requires authentication for every endpoint", async () => {
		for (const [path, method] of paths)
			expect(
				(await apiRequest(`/admin${path}`, { method, body: method === "GET" ? undefined : {} }))
					.status,
			).toBe(401);
	});
	it("rejects students and teachers for every endpoint", async () => {
		for (const login of ["student1", "teacher"] as const) {
			const cookie = await signInDemo(login);
			for (const [path, method] of paths)
				expect(
					(
						await apiRequest(`/admin${path}`, {
							cookie,
							method,
							body: method === "GET" ? undefined : {},
						})
					).status,
				).toBe(403);
		}
	});
});
it("creates, edits and disables an account; sessions end and history remains", async () => {
	const created = await apiRequest("/admin/users", { cookie: admin, body: userBody });
	expect(created.status).toBe(201);
	const { id } = (await created.json()) as { id: string };
	const cookie = await signIn(userBody.login, userBody.password);
	await recordEvent(env.DB, {
		actorId: id,
		type: "material_opened",
		itemId: "itm_intro_1_1",
		payload: {},
		idempotencyKey: "managed_history",
	});
	const edit = await apiRequest(`/admin/users/${id}`, {
		cookie: admin,
		method: "PATCH",
		body: { ...userBody, fullName: "Новое имя", active: false, password: undefined },
	});
	expect(edit.status).toBe(204);
	expect((await apiRequest("/auth/me", { cookie })).status).toBe(401);
	expect(
		(
			await apiRequest("/auth/login", {
				body: { login: userBody.login, password: userBody.password },
			})
		).status,
	).toBe(403);
	expect(await listEvents(env.DB, { actorId: id })).toHaveLength(1);
	expect(
		(
			await apiRequest("/admin/users", {
				cookie: admin,
				body: { ...userBody, login: userBody.login.toUpperCase() },
			})
		).status,
	).toBe(409);
});
it("protects the last active admin from deactivation and demotion", async () => {
	for (const body of [
		{ login: "admin", fullName: "Администратор", role: "admin", active: false },
		{ login: "admin", fullName: "Администратор", role: "student", active: true },
	])
		expect(
			(await apiRequest("/admin/users/usr_admin", { cookie: admin, method: "PATCH", body })).status,
		).toBe(409);
});
it("assigns and removes groups, students, teachers and courses with immediate access changes", async () => {
	await createUser("assignment_student", "student");
	await createUser("assignment_teacher", "teacher");
	const student = await signIn("assignment_student", "password1"),
		teacher = await signIn("assignment_teacher", "password1");
	const response = await apiRequest("/admin/groups", {
		cookie: admin,
		body: { name: "Новая группа" },
	});
	expect(response.status).toBe(201);
	const { id } = (await response.json()) as { id: string };
	const body = {
		name: "Новая группа",
		studentIds: ["assignment_student"],
		teacherIds: ["assignment_teacher"],
		courseIds: ["crs_intro"],
	};
	expect(
		(await apiRequest(`/admin/groups/${id}`, { cookie: admin, method: "PUT", body })).status,
	).toBe(204);
	expect((await apiRequest("/student/courses/crs_intro", { cookie: student })).status).toBe(200);
	expect((await apiRequest("/teacher/courses/crs_intro", { cookie: teacher })).status).toBe(200);
	expect(
		(
			await apiRequest(`/admin/groups/${id}`, {
				cookie: admin,
				method: "PUT",
				body: { ...body, courseIds: [] },
			})
		).status,
	).toBe(204);
	expect((await apiRequest("/student/courses/crs_intro", { cookie: student })).status).toBe(404);
	expect((await apiRequest("/teacher/courses/crs_intro", { cookie: teacher })).status).toBe(404);
	expect(
		(
			await apiRequest(`/admin/groups/${id}`, {
				cookie: admin,
				method: "PUT",
				body: { ...body, studentIds: ["assignment_teacher"] },
			})
		).status,
	).toBe(400);
});
it("previews every CSV row and reports missing, duplicate and existing accounts without creating users", async () => {
	const result = await apiRequest("/admin/groups/grp_ivt101/import/preview", {
		cookie: admin,
		body: {
			csv: "login;fullName\nmissing;\ndup;Имя\nDUP;Другое имя\nstudent1;Существующий\nvalid_preview;Новый студент",
		},
	});
	expect(result.status).toBe(200);
	const preview = (await result.json()) as CsvPreviewResponse;
	expect(preview.valid).toBe(false);
	expect(preview.rows.map((r) => r.errors.length > 0)).toEqual([true, true, true, true, false]);
	expect(
		await env.DB.prepare("SELECT id FROM users WHERE login='valid_preview'").first(),
	).toBeNull();
	expect(
		(await apiRequest(`/admin/imports/${preview.id}/confirm`, { cookie: admin, method: "POST" }))
			.status,
	).toBe(404);
});
it("imports semicolon and comma UTF-8 files only after confirmation and downloads passwords once", async () => {
	for (const [suffix, delimiter] of [
		["comma", ","],
		["semi", ";"],
	]) {
		const login = `csv_${suffix}`;
		const response = await apiRequest("/admin/groups/grp_ivt101/import/preview", {
			cookie: admin,
			body: { csv: `\uFEFFlogin${delimiter}fullName\r\n${login}${delimiter}"Иванов, Иван"` },
		});
		const preview = (await response.json()) as CsvPreviewResponse;
		expect(preview.valid).toBe(true);
		expect(
			await env.DB.prepare("SELECT id FROM users WHERE login=?").bind(login).first(),
		).toBeNull();
		const confirmed = await apiRequest(`/admin/imports/${preview.id}/confirm`, {
			cookie: admin,
			method: "POST",
		});
		expect(confirmed.status).toBe(200);
		expect(((await confirmed.json()) as CsvConfirmResponse).created).toBe(1);
		expect(
			(await apiRequest(`/admin/imports/${preview.id}/confirm`, { cookie: admin, method: "POST" }))
				.status,
		).toBe(409);
		const downloaded = await apiRequest(`/admin/imports/${preview.id}/download`, {
			cookie: admin,
			method: "POST",
		});
		expect(downloaded.status).toBe(200);
		const { csv } = (await downloaded.json()) as CsvDownloadResponse;
		expect(csv).toContain(login);
		const password = /;"([a-f0-9]{20})"$/.exec(csv)?.[1];
		expect(password).toBeTruthy();
		const cookie = await signIn(login, password!);
		expect((await apiRequest("/student/courses/crs_intro", { cookie })).status).toBe(200);
		expect(
			(await apiRequest(`/admin/imports/${preview.id}/download`, { cookie: admin, method: "POST" }))
				.status,
		).toBe(404);
	}
});
it("revalidates uniqueness at confirmation and rolls back an entire conflicting import", async () => {
	const response = await apiRequest("/admin/groups/grp_ivt101/import/preview", {
		cookie: admin,
		body: { csv: "login,fullName\nconflict_first,Первый\nconflict_second,Второй" },
	});
	const preview = (await response.json()) as CsvPreviewResponse;
	await createUser("conflict_second", "student");
	expect(
		(await apiRequest(`/admin/imports/${preview.id}/confirm`, { cookie: admin, method: "POST" }))
			.status,
	).toBe(409);
	expect(
		await env.DB.prepare("SELECT id FROM users WHERE login='conflict_first'").first(),
	).toBeNull();
});
it("does not expose another administrator's import or expired passwords", async () => {
	await createUser("import_other_admin", "admin");
	const other = await signIn("import_other_admin", "password1");
	const response = await apiRequest("/admin/groups/grp_ivt101/import/preview", {
		cookie: admin,
		body: { csv: "login,fullName\nprivate_import,Студент" },
	});
	const { id } = (await response.json()) as CsvPreviewResponse;
	expect(
		(await apiRequest(`/admin/imports/${id}/confirm`, { cookie: other, method: "POST" })).status,
	).toBe(404);
	await env.DB.prepare("UPDATE student_imports SET expires_at='2000-01-01T00:00:00Z' WHERE id=?")
		.bind(id)
		.run();
	expect(
		(await apiRequest(`/admin/imports/${id}/confirm`, { cookie: admin, method: "POST" })).status,
	).toBe(404);
});

it("serializes concurrent confirmation and credential downloads", async () => {
	const previewResponse = await apiRequest("/admin/groups/grp_ivt101/import/preview", {
		cookie: admin,
		body: { csv: "login,fullName\nconcurrent_import,Параллельный импорт" },
	});
	const { id } = (await previewResponse.json()) as CsvPreviewResponse;
	const confirms = await Promise.all(
		[0, 1].map(() => apiRequest(`/admin/imports/${id}/confirm`, { cookie: admin, method: "POST" })),
	);
	expect(confirms.map((r) => r.status).sort()).toEqual([200, 409]);
	const count = await env.DB.prepare(
		"SELECT count(*) AS total FROM users WHERE login='concurrent_import'",
	).first<{ total: number }>();
	expect(count?.total).toBe(1);
	const downloads = await Promise.all(
		[0, 1].map(() =>
			apiRequest(`/admin/imports/${id}/download`, { cookie: admin, method: "POST" }),
		),
	);
	expect(downloads.map((r) => r.status).sort()).toEqual([200, 404]);
	const successful = downloads.find((r) => r.status === 200)!;
	expect(((await successful.json()) as CsvDownloadResponse).csv).toContain("concurrent_import");
});
it("role edits immediately revoke the old role's API access", async () => {
	await createUser("role_switch_student", "student");
	const cookie = await signIn("role_switch_student", "password1");
	const result = await apiRequest("/admin/users/role_switch_student", {
		cookie: admin,
		method: "PATCH",
		body: {
			login: "role_switch_student",
			fullName: "Новый преподаватель",
			role: "teacher",
			active: true,
		},
	});
	expect(result.status).toBe(204);
	expect((await apiRequest("/student/courses", { cookie })).status).toBe(403);
	expect((await apiRequest("/teacher/overview", { cookie })).status).toBe(200);
});
