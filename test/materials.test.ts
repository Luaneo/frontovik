import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { StudentProgressResponse } from "../src/shared/analytics.ts";
import type {
	CourseAuthoringResponse,
	CreateCourseResponse,
	CreatedResponse,
	MaterialEditorResponse,
	StudentMaterialResponse,
	UploadFileResponse,
} from "../src/shared/materials.ts";
import { MAX_FILE_BYTES } from "../src/shared/materials.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";

const GROUP = "grp_ivt101"; // taught by `teacher`, students student1 and student2

let teacher: string;
let otherTeacher: string;
let student: string;
let outsider: string; // a student in no group
let admin: string;

beforeAll(async () => {
	teacher = await signInDemo("teacher");
	student = await signInDemo("student1");
	admin = await signInDemo("admin");
	const t2 = await createUser("mat_teacher2", "teacher");
	otherTeacher = await signIn(t2.login, t2.password);
	const s3 = await createUser("mat_student3", "student");
	outsider = await signIn(s3.login, s3.password);
});

async function json<T>(response: Response, status = 200): Promise<T> {
	expect(response.status, await response.clone().text()).toBe(status);
	return (await response.json()) as T;
}

async function newCourse(title = "Курс для теста"): Promise<string> {
	const response = await apiRequest("/teacher/courses", {
		cookie: teacher,
		body: { title, description: "" },
	});
	return (await json<CreateCourseResponse>(response, 201)).course.id;
}

async function newModule(courseId: string, title = "Модуль"): Promise<string> {
	const response = await apiRequest(`/teacher/courses/${courseId}/modules`, {
		cookie: teacher,
		body: { title },
	});
	return (await json<CreatedResponse>(response, 201)).id;
}

async function newMaterial(moduleId: string, title = "Материал"): Promise<string> {
	const response = await apiRequest(`/teacher/modules/${moduleId}/materials`, {
		cookie: teacher,
		body: { title },
	});
	return (await json<CreatedResponse>(response, 201)).id;
}

async function authoring(courseId: string) {
	return json<CourseAuthoringResponse>(
		await apiRequest(`/teacher/courses/${courseId}/authoring`, { cookie: teacher }),
	);
}

function saveMaterial(itemId: string, body: { title: string; body: string; published: boolean }) {
	return apiRequest(`/teacher/materials/${itemId}`, { method: "PUT", cookie: teacher, body });
}

function assign(courseId: string, groupIds: string[], cookie = teacher) {
	return apiRequest(`/teacher/courses/${courseId}/groups`, {
		method: "PUT",
		cookie,
		body: { groupIds },
	});
}

/** A published material in a course assigned to student1's group. */
async function publishedMaterial(body = "Текст") {
	const courseId = await newCourse();
	const itemId = await newMaterial(await newModule(courseId));
	expect((await saveMaterial(itemId, { title: "Материал", body, published: true })).status).toBe(
		204,
	);
	expect((await assign(courseId, [GROUP])).status).toBe(204);
	return { courseId, itemId };
}

function upload(itemId: string, bytes: Uint8Array, name: string, type: string, cookie = teacher) {
	return exports.default.fetch(
		new Request(`http://lms.test/api/teacher/materials/${itemId}/files`, {
			method: "POST",
			headers: { Cookie: cookie, "Content-Type": type, "X-File-Name": encodeURIComponent(name) },
			body: bytes,
		}),
	);
}

function download(url: string, cookie?: string) {
	return apiRequest(url.replace(/^\/api/, ""), { cookie });
}

async function countEvents(type: string, actorId: string, itemId: string): Promise<number> {
	const row = await env.DB.prepare(
		"SELECT count(*) AS n FROM events WHERE type = ? AND actor_id = ? AND item_id = ?",
	)
		.bind(type, actorId, itemId)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

describe("course authoring access", () => {
	it("lets a teacher create a course and build its outline", async () => {
		const courseId = await newCourse("Мой новый курс");
		const moduleId = await newModule(courseId, "Первый модуль");
		const itemId = await newMaterial(moduleId, "Первый материал");

		const { course, groups } = await authoring(courseId);
		expect(course.title).toBe("Мой новый курс");
		expect(course.modules).toMatchObject([
			{
				id: moduleId,
				title: "Первый модуль",
				items: [{ id: itemId, kind: "material", title: "Первый материал", published: false }],
			},
		]);
		expect(groups).toEqual([{ id: GROUP, name: "ИВТ-101", assigned: false }]);
	});

	it("hides another teacher's course behind 404 for every authoring call", async () => {
		const courseId = await newCourse();
		const moduleId = await newModule(courseId);
		const itemId = await newMaterial(moduleId);
		const calls: [string, string, unknown?][] = [
			["GET", `/teacher/courses/${courseId}/authoring`],
			["PATCH", `/teacher/courses/${courseId}`, { title: "Чужой", description: "" }],
			["PUT", `/teacher/courses/${courseId}/groups`, { groupIds: [] }],
			["POST", `/teacher/courses/${courseId}/modules`, { title: "Чужой" }],
			["PATCH", `/teacher/modules/${moduleId}`, { title: "Чужой" }],
			["POST", `/teacher/modules/${moduleId}/move`, { direction: "up" }],
			["DELETE", `/teacher/modules/${moduleId}`],
			["POST", `/teacher/modules/${moduleId}/materials`, { title: "Чужой" }],
			["PATCH", `/teacher/items/${itemId}`, { published: true }],
			["POST", `/teacher/items/${itemId}/move`, { direction: "down" }],
			["DELETE", `/teacher/items/${itemId}`],
			["GET", `/teacher/materials/${itemId}`],
			["PUT", `/teacher/materials/${itemId}`, { title: "x", body: "x", published: true }],
		];
		for (const [method, path, body] of calls) {
			const response = await apiRequest(path, { method, body, cookie: otherTeacher });
			expect(response.status, `${method} ${path}`).toBe(404);
		}
		expect(
			(await upload(itemId, new Uint8Array([1]), "a.txt", "text/plain", otherTeacher)).status,
		).toBe(404);
		// Nothing changed for the owner.
		expect((await authoring(courseId)).course.modules[0]?.items).toHaveLength(1);
	});

	it("refuses other roles (403) and signed-out visitors (401)", async () => {
		const body = { title: "Курс", description: "" };
		expect((await apiRequest("/teacher/courses", { cookie: student, body })).status).toBe(403);
		expect((await apiRequest("/teacher/courses", { cookie: admin, body })).status).toBe(403);
		expect((await apiRequest("/teacher/courses", { body })).status).toBe(401);
	});

	it("validates input", async () => {
		const courseId = await newCourse();
		const bad = await apiRequest(`/teacher/courses/${courseId}/modules`, {
			cookie: teacher,
			body: { title: "   " },
		});
		expect(bad.status).toBe(400);
	});

	it("assigns the course only to the teacher's own groups", async () => {
		const courseId = await newCourse();
		await env.DB.prepare("INSERT INTO groups (id, name) VALUES ('grp_mat_other', 'Чужая')").run();
		expect((await assign(courseId, ["grp_mat_other"])).status).toBe(404);

		expect((await assign(courseId, [GROUP])).status).toBe(204);
		expect((await authoring(courseId)).groups).toEqual([
			{ id: GROUP, name: "ИВТ-101", assigned: true },
		]);
		expect((await assign(courseId, [])).status).toBe(204);
		expect((await authoring(courseId)).groups[0]?.assigned).toBe(false);
	});
});

describe("ordering", () => {
	it("moves modules and items up and down", async () => {
		const courseId = await newCourse();
		const a = await newModule(courseId, "A");
		const b = await newModule(courseId, "B");
		const move = (path: string, direction: "up" | "down") =>
			apiRequest(path, { cookie: teacher, body: { direction } });

		expect((await move(`/teacher/modules/${b}/move`, "up")).status).toBe(204);
		expect((await authoring(courseId)).course.modules.map((m) => m.title)).toEqual(["B", "A"]);
		// Already first: a no-op, not an error.
		expect((await move(`/teacher/modules/${b}/move`, "up")).status).toBe(204);
		expect((await authoring(courseId)).course.modules.map((m) => m.title)).toEqual(["B", "A"]);

		const first = await newMaterial(a, "1");
		await newMaterial(a, "2");
		const third = await newMaterial(a, "3");
		await move(`/teacher/items/${third}/move`, "up");
		await move(`/teacher/items/${first}/move`, "down");
		const titles = (await authoring(courseId)).course.modules[1]?.items.map((i) => i.title);
		expect(titles).toEqual(["3", "1", "2"]);
	});
});

describe("reading materials", () => {
	it("shows a student only published materials of courses assigned to their group", async () => {
		const courseId = await newCourse();
		const itemId = await newMaterial(await newModule(courseId));
		await saveMaterial(itemId, { title: "Тема", body: "# Заголовок", published: false });
		const read = (cookie: string) => apiRequest(`/student/materials/${itemId}`, { cookie });

		expect((await read(student)).status).toBe(404); // not assigned, not published
		await assign(courseId, [GROUP]);
		expect((await read(student)).status).toBe(404); // still a draft
		await apiRequest(`/teacher/items/${itemId}`, {
			method: "PATCH",
			cookie: teacher,
			body: { published: true },
		});
		const { material, completed } = await json<StudentMaterialResponse>(await read(student));
		expect(material).toMatchObject({ id: itemId, courseId, title: "Тема", body: "# Заголовок" });
		expect(completed).toBe(false);

		expect((await read(outsider)).status).toBe(404);
		expect((await read(teacher)).status).toBe(403);
	});

	it("records «opened» and «completed» once per student", async () => {
		const { courseId, itemId } = await publishedMaterial();
		await apiRequest(`/student/materials/${itemId}`, { cookie: student });
		await apiRequest(`/student/materials/${itemId}`, { cookie: student });
		expect(await countEvents("material_opened", "usr_student1", itemId)).toBe(1);
		expect(await countEvents("material_completed", "usr_student1", itemId)).toBe(0);

		for (let i = 0; i < 2; i++) {
			const done = await apiRequest(`/student/materials/${itemId}/complete`, {
				method: "POST",
				cookie: student,
			});
			expect(done.status).toBe(200);
		}
		expect(await countEvents("material_completed", "usr_student1", itemId)).toBe(1);

		const again = await json<StudentMaterialResponse>(
			await apiRequest(`/student/materials/${itemId}`, { cookie: student }),
		);
		expect(again.completed).toBe(true);
		const { progress } = await json<StudentProgressResponse>(
			await apiRequest(`/student/courses/${courseId}/progress`, { cookie: student }),
		);
		expect(progress.modules[0]?.items[0]).toMatchObject({ id: itemId, done: true });
		expect(progress.percent).toBe(100);
	});

	it("doesn't let a student complete a material they can't read", async () => {
		const { itemId } = await publishedMaterial();
		const response = await apiRequest(`/student/materials/${itemId}/complete`, {
			method: "POST",
			cookie: outsider,
		});
		expect(response.status).toBe(404);
	});
});

describe("files", () => {
	const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

	it("serves an image to the owner and to students who may read the material", async () => {
		const courseId = await newCourse();
		const itemId = await newMaterial(await newModule(courseId));
		const { file } = await json<UploadFileResponse>(
			await upload(itemId, PNG, "схема 1.png", "image/png"),
			201,
		);
		expect(file).toMatchObject({ name: "схема 1.png", contentType: "image/png", size: 8 });
		expect(file.url).toBe(`/api/files/${file.id}/${encodeURIComponent("схема 1.png")}`);

		const owner = await download(file.url, teacher);
		expect(owner.status).toBe(200);
		expect(new Uint8Array(await owner.arrayBuffer())).toEqual(PNG);
		expect(owner.headers.get("Content-Type")).toBe("image/png");
		expect(owner.headers.get("Content-Disposition")).toMatch(/^inline;/);
		expect(owner.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(owner.headers.get("Content-Security-Policy")).toContain("sandbox");

		// A draft in an unassigned course: nobody else.
		expect((await download(file.url, student)).status).toBe(404);
		await assign(courseId, [GROUP]);
		expect((await download(file.url, student)).status).toBe(404);
		await saveMaterial(itemId, {
			title: "Материал",
			body: `![схема](${file.url})`,
			published: true,
		});
		expect((await download(file.url, student)).status).toBe(200);

		expect((await download(file.url, outsider)).status).toBe(404);
		expect((await download(file.url, otherTeacher)).status).toBe(404);
		expect((await download(file.url, admin)).status).toBe(404);
		expect((await download(file.url)).status).toBe(401);
	});

	it("downloads other files as attachments and lists them for the student", async () => {
		const { itemId } = await publishedMaterial();
		const html = new TextEncoder().encode("<script>alert(1)</script>");
		const { file } = await json<UploadFileResponse>(
			await upload(itemId, html, "page.html", "text/html; charset=utf-8"),
			201,
		);
		await upload(itemId, PNG, "pic.png", "image/png");

		const response = await download(file.url, student);
		expect(response.headers.get("Content-Disposition")).toMatch(/^attachment;/);
		expect(response.headers.get("Content-Type")).toBe("text/html");

		const { material } = await json<StudentMaterialResponse>(
			await apiRequest(`/student/materials/${itemId}`, { cookie: student }),
		);
		expect(material.attachments.map((a) => a.name)).toEqual(["page.html"]);
	});

	it("rejects files over the size limit and empty files", async () => {
		const itemId = await newMaterial(await newModule(await newCourse()));
		const big = await upload(
			itemId,
			new Uint8Array(MAX_FILE_BYTES + 1),
			"big.bin",
			"application/zip",
		);
		expect(big.status).toBe(413);
		expect((await upload(itemId, new Uint8Array(0), "empty.txt", "text/plain")).status).toBe(400);
	});

	it("deletes a file for good", async () => {
		const itemId = await newMaterial(await newModule(await newCourse()));
		const { file } = await json<UploadFileResponse>(
			await upload(itemId, PNG, "x.png", "image/png"),
			201,
		);
		expect(
			(await apiRequest(`/teacher/files/${file.id}`, { method: "DELETE", cookie: otherTeacher }))
				.status,
		).toBe(404);
		expect(
			(await apiRequest(`/teacher/files/${file.id}`, { method: "DELETE", cookie: teacher })).status,
		).toBe(204);
		expect((await download(file.url, teacher)).status).toBe(404);
		expect(await env.FILES.get(file.id)).toBeNull();
		const { material } = await json<MaterialEditorResponse>(
			await apiRequest(`/teacher/materials/${itemId}`, { cookie: teacher }),
		);
		expect(material.files).toEqual([]);
	});
});

describe("deleting", () => {
	it("deletes untouched content but refuses what students already studied", async () => {
		const { courseId, itemId } = await publishedMaterial();
		const moduleId = (await authoring(courseId)).course.modules[0]!.id;
		const spare = await newMaterial(moduleId, "Лишний");

		expect(
			(await apiRequest(`/teacher/items/${spare}`, { method: "DELETE", cookie: teacher })).status,
		).toBe(204);

		await apiRequest(`/student/materials/${itemId}`, { cookie: student }); // records «opened»
		const item = await apiRequest(`/teacher/items/${itemId}`, {
			method: "DELETE",
			cookie: teacher,
		});
		expect(item.status).toBe(409);
		expect((await item.json<{ error: { code: string } }>()).error.code).toBe("conflict");
		const module = await apiRequest(`/teacher/modules/${moduleId}`, {
			method: "DELETE",
			cookie: teacher,
		});
		expect(module.status).toBe(409);

		const empty = await newModule(courseId, "Пустой");
		expect(
			(await apiRequest(`/teacher/modules/${empty}`, { method: "DELETE", cookie: teacher })).status,
		).toBe(204);
	});
});
