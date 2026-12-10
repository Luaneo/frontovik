import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import type {
	AdminOverviewResponse,
	CourseOutlineResponse,
	StudentCoursesResponse,
	TeacherOverviewResponse,
} from "../src/shared/api.ts";
import type { Role } from "../src/shared/roles.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";

const ROLE_ENDPOINTS: Record<Role, string> = {
	student: "/student/courses",
	teacher: "/teacher/overview",
	admin: "/admin/overview",
};

const DEMO_LOGIN: Record<Role, "student1" | "teacher" | "admin"> = {
	student: "student1",
	teacher: "teacher",
	admin: "admin",
};

describe("role matrix (enforced by the API, not the UI)", () => {
	for (const [endpointRole, path] of Object.entries(ROLE_ENDPOINTS)) {
		it(`${path} → 401 when signed out`, async () => {
			expect((await apiRequest(path)).status).toBe(401);
		});

		for (const role of Object.keys(DEMO_LOGIN) as Role[]) {
			const expected = role === endpointRole ? 200 : 403;
			it(`${path} → ${expected} for ${role}`, async () => {
				const cookie = await signInDemo(DEMO_LOGIN[role]);
				expect((await apiRequest(path, { cookie })).status).toBe(expected);
			});
		}
	}

	it("unknown API routes return a JSON 404", async () => {
		const response = await apiRequest("/nope");
		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({ error: { code: "not_found" } });
	});
});

describe("student", () => {
	it("sees only courses assigned to their group", async () => {
		const cookie = await signInDemo("student1");
		const { courses } = (await (
			await apiRequest("/student/courses", { cookie })
		).json()) as StudentCoursesResponse;
		expect(courses.map((course) => course.id)).toEqual(["crs_intro"]);
	});

	it("gets the ordered outline of an assigned course", async () => {
		const cookie = await signInDemo("student1");
		const response = await apiRequest("/student/courses/crs_intro", { cookie });
		expect(response.status).toBe(200);
		const { course } = (await response.json()) as CourseOutlineResponse;
		expect(course.modules.map((module) => module.title)).toEqual([
			"Как устроен компьютер",
			"Представление информации",
		]);
		expect(course.modules[1]?.items.map((item) => [item.kind, item.title])).toEqual([
			["material", "Системы счисления"],
			["material", "Кодирование текста"],
			["test", "Тест: системы счисления"],
		]);
	});

	it("does not see unpublished items", async () => {
		await env.DB.prepare(
			"INSERT INTO items (id, module_id, kind, title, position, published) VALUES ('itm_hidden', 'mod_intro_1', 'material', 'Скрытый', 9, 0)",
		).run();
		const cookie = await signInDemo("student1");
		const { course } = (await (
			await apiRequest("/student/courses/crs_intro", { cookie })
		).json()) as CourseOutlineResponse;
		const titles = course.modules.flatMap((module) => module.items.map((item) => item.title));
		expect(titles).not.toContain("Скрытый");
	});

	it("gets 404 for an unassigned or missing course, even by direct request", async () => {
		const cookie = await signInDemo("student1");
		expect((await apiRequest("/student/courses/crs_draft", { cookie })).status).toBe(404);
		expect((await apiRequest("/student/courses/does_not_exist", { cookie })).status).toBe(404);
	});

	it("a student outside the group sees nothing", async () => {
		const outsider = await createUser("usr_outsider", "student");
		const cookie = await signIn(outsider.login, outsider.password);
		const { courses } = (await (
			await apiRequest("/student/courses", { cookie })
		).json()) as StudentCoursesResponse;
		expect(courses).toEqual([]);
		expect((await apiRequest("/student/courses/crs_intro", { cookie })).status).toBe(404);
	});
});

describe("teacher", () => {
	it("sees their groups with student counts and assigned courses, plus owned courses", async () => {
		const cookie = await signInDemo("teacher");
		const overview = (await (
			await apiRequest("/teacher/overview", { cookie })
		).json()) as TeacherOverviewResponse;
		expect(overview.groups).toEqual([
			{
				id: "grp_ivt101",
				name: "ИВТ-101",
				studentCount: 2,
				courses: [expect.objectContaining({ id: "crs_intro" })],
			},
		]);
		expect(overview.ownedCourses.map((course) => course.id).sort()).toEqual([
			"crs_draft",
			"crs_intro",
		]);
	});

	it("sees unpublished items in their own course outline", async () => {
		await env.DB.prepare(
			"INSERT INTO items (id, module_id, kind, title, position, published) VALUES ('itm_teacher_draft', 'mod_intro_1', 'test', 'Черновик теста', 9, 0)",
		).run();
		const cookie = await signInDemo("teacher");
		const { course } = (await (
			await apiRequest("/teacher/courses/crs_intro", { cookie })
		).json()) as CourseOutlineResponse;
		const draft = course.modules[0]?.items.find((item) => item.id === "itm_teacher_draft");
		expect(draft?.published).toBe(false);
	});

	it("another teacher sees neither the group nor the course", async () => {
		const other = await createUser("usr_other_teacher", "teacher");
		const cookie = await signIn(other.login, other.password);
		const overview = (await (
			await apiRequest("/teacher/overview", { cookie })
		).json()) as TeacherOverviewResponse;
		expect(overview).toEqual({ groups: [], ownedCourses: [] });
		expect((await apiRequest("/teacher/courses/crs_intro", { cookie })).status).toBe(404);
	});
});

describe("admin", () => {
	async function adminOverview(cookie: string): Promise<AdminOverviewResponse> {
		return (await (
			await apiRequest("/admin/overview", { cookie })
		).json()) as AdminOverviewResponse;
	}

	it("counts active users per role", async () => {
		const cookie = await signInDemo("admin");
		const before = await adminOverview(cookie);
		await createUser("usr_new_student", "student");
		await createUser("usr_inactive_teacher", "teacher", { active: false });
		const after = await adminOverview(cookie);
		expect(after.userCounts).toEqual({
			...before.userCounts,
			student: before.userCounts.student + 1,
		});
	});

	it("sees groups and courses across the system", async () => {
		const cookie = await signInDemo("admin");
		const overview = await adminOverview(cookie);
		expect(overview.groups).toEqual([
			{
				id: "grp_ivt101",
				name: "ИВТ-101",
				studentCount: 2,
				teacherNames: ["Иванова Мария Петровна"],
				courseTitles: ["Демокурс: как устроен компьютер"],
			},
		]);
		expect(overview.courses.map((course) => [course.id, course.groupCount])).toEqual([
			["crs_intro", 1],
			["crs_draft", 0],
		]);
	});
});
