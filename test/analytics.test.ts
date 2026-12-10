import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import type { CourseOutline } from "../src/shared/api.ts";
import type {
	DashboardResponse,
	GroupResultsResponse,
	StudentProgressResponse,
} from "../src/shared/analytics.ts";
import { calculateProgress, progressBand } from "../src/shared/progress.ts";
import { seedFixtureHistory } from "../src/worker/db/fixture-history.ts";
import { listEvents, recordEvent } from "../src/worker/events.ts";
import { apiRequest, createUser, signIn, signInDemo } from "./helpers.ts";
describe("shared completion rule", () => {
	it("empty modules/courses are not complete; unpublished items do not count", () => {
		const course: CourseOutline = {
			id: "empty",
			title: "",
			description: "",
			modules: [
				{
					id: "m",
					title: "",
					position: 1,
					items: [{ id: "hidden", title: "", kind: "test", position: 1, published: false }],
				},
			],
		};
		expect(calculateProgress(course, [])).toMatchObject({ total: 0, percent: 0, complete: false });
		expect(calculateProgress(course, []).modules[0]?.complete).toBe(false);
		expect([49, 50, 79, 80].map(progressBand)).toEqual(["danger", "warning", "warning", "success"]);
	});
});
describe("event-based reports", () => {
	it("creates deterministic ten-student history including failures and repeated attempts", async () => {
		await seedFixtureHistory(env.DB);
		const before = await listEvents(env.DB, { limit: -1 });
		await seedFixtureHistory(env.DB);
		const after = await listEvents(env.DB, { limit: -1 });
		expect(after).toEqual(before);
		const students = await env.DB.prepare(
			"SELECT count(*) AS n FROM group_students WHERE group_id='grp_ivt101'",
		).first<{ n: number }>();
		expect(students?.n).toBe(10);
		expect(after.some((e) => e.type === "test_graded" && !e.payload.passed)).toBe(true);
		expect(after.some((e) => e.type === "test_graded" && e.payload.attemptNumber === 2)).toBe(true);
	});
	it("returns own progress and rejects foreign courses; ignores actorId supplied by student", async () => {
		const cookie = await signInDemo("student1");
		const r = await apiRequest("/student/courses/crs_intro/progress?actorId=usr_student10", {
			cookie,
		});
		const body = (await r.json()) as StudentProgressResponse;
		expect(r.status).toBe(200);
		expect(body.progress.percent).toBe(100);
		expect(body.progress.modules.every((m) => m.complete)).toBe(true);
		expect((await apiRequest("/student/courses/crs_draft/progress", { cookie })).status).toBe(404);
		const other = await createUser("unassigned_student", "student");
		expect(
			(
				await apiRequest("/student/courses/crs_intro/progress", {
					cookie: await signIn(other.login, other.password),
				})
			).status,
		).toBe(404);
	});
	it("restricts group reports to assigned teachers and includes attempts and difficult questions", async () => {
		const cookie = await signInDemo("teacher");
		const r = await apiRequest("/teacher/groups/grp_ivt101/courses/crs_intro/results", { cookie });
		expect(r.status).toBe(200);
		const body = (await r.json()) as GroupResultsResponse;
		expect(body.students).toHaveLength(10);
		expect(body.tests.attempts).toBeGreaterThan(18);
		expect(body.questions.some((q) => q.hardest && q.correctPercent < 100)).toBe(true);
		// Teachers see the question itself, not its id.
		const seeded = body.questions.find((q) => q.questionId === "itm_intro_1_2:q1");
		expect(seeded?.prompt).toBe("Какое устройство выполняет команды программы?");
		expect(
			body.students
				.find((s) => s.user.id === "usr_student3")
				?.progress.modules[0]?.items.find((i) => i.kind === "test")?.attemptsUsed,
		).toBe(2);
		const other = await createUser("other_teacher", "teacher");
		expect(
			(
				await apiRequest("/teacher/groups/grp_ivt101/courses/crs_intro/results", {
					cookie: await signIn(other.login, other.password),
				})
			).status,
		).toBe(404);
		expect(
			(await apiRequest("/teacher/groups/grp_ivt101/courses/crs_draft/results", { cookie })).status,
		).toBe(404);
	});
	it("admin dashboard reuses report averages and activity; forbidden to other roles", async () => {
		const cookie = await signInDemo("admin");
		const r = await apiRequest("/admin/dashboard", { cookie });
		expect(r.status).toBe(200);
		const body = (await r.json()) as DashboardResponse;
		expect(body.studentCount).toBeGreaterThanOrEqual(10);
		expect(body.groups[0]?.studentCount).toBe(10);
		expect(body.activity.some((day) => day.date === "2026-09-01")).toBe(true);
		const report = (await (
			await apiRequest("/teacher/groups/grp_ivt101/courses/crs_intro/results", {
				cookie: await signInDemo("teacher"),
			})
		).json()) as GroupResultsResponse;
		expect(body.groups[0]?.averageProgress).toBe(report.averageProgress);
		for (const role of ["student1", "teacher"] as const)
			expect(
				(await apiRequest("/admin/dashboard", { cookie: await signInDemo(role) })).status,
			).toBe(403);
		expect((await apiRequest("/admin/dashboard")).status).toBe(401);
		expect(
			(
				await apiRequest("/teacher/groups/grp_ivt101/courses/crs_intro/results", {
					cookie: await signInDemo("student1"),
				})
			).status,
		).toBe(403);
		expect((await apiRequest("/student/courses/crs_intro/progress", { cookie })).status).toBe(403);
	});
	it("does not truncate progress after the default event page size", async () => {
		const actorId = "history_many";
		await createUser(actorId, "student");
		const inserts = Array.from({ length: 1001 }, (_, i) =>
			env.DB.prepare(
				"INSERT INTO events(id,type,version,actor_id,course_id,item_id,payload,idempotency_key,created_at) VALUES(?,'material_opened',1,?,'crs_intro','itm_intro_1_1','{}',?,'2026-01-01T00:00:00.000Z')",
			).bind(`many${i}`, actorId, `many${i}`),
		);
		for (let i = 0; i < inserts.length; i += 50) await env.DB.batch(inserts.slice(i, i + 50));
		await recordEvent(env.DB, {
			actorId,
			type: "material_completed",
			itemId: "itm_intro_1_1",
			payload: {},
			idempotencyKey: "many-complete",
		});
		const { studentProgress } = await import("../src/worker/analytics.ts");
		expect((await studentProgress(env.DB, actorId, "crs_intro")).progress.completed).toBe(1);
	});
});
