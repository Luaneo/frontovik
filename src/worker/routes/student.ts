import type { StudentProgressResponse, GamificationResponse } from "../../shared/analytics.ts";
import { studentProgress } from "../analytics.ts";
import { gamification } from "../gamification.ts";
import { Hono } from "hono";
import type { CourseOutlineResponse, StudentCoursesResponse } from "../../shared/api.ts";
import type { CompleteMaterialResponse, StudentMaterialResponse } from "../../shared/materials.ts";
import { isInlineImage } from "../../shared/materials.ts";
import { studentCanAccessCourse, studentReadableItem } from "../access.ts";
import { listEvents, recordEvent } from "../events.ts";
import { listItemFiles, toMaterialFile } from "../files.ts";
import { type CourseRow, loadCourseOutline, toCourseSummary } from "../db/outline.ts";
import { notFound } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import { studentTestRoutes } from "./student-tests.ts";
import type { AppEnv } from "../types.ts";

/** A published material in a course assigned to the student's group, or 404. */
async function readableMaterial(db: D1Database, studentId: string, itemId: string) {
	const item = await studentReadableItem(db, studentId, itemId);
	if (!item || item.kind !== "material") throw notFound("Материал не найден");
	return item;
}

export const studentRoutes = new Hono<AppEnv>()
	.use(requireRole("student"))
	.route("/", studentTestRoutes)
	.get("/materials/:itemId", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		const db = c.env.DB;
		const item = await readableMaterial(db, user.id, itemId);
		const [row, files, completed] = await Promise.all([
			db
				.prepare(
					`SELECT i.title, COALESCE(m.body, '') AS body FROM items i
					 LEFT JOIN materials m ON m.item_id = i.id WHERE i.id = ?`,
				)
				.bind(itemId)
				.first<{ title: string; body: string }>(),
			listItemFiles(db, itemId),
			listEvents(db, {
				actorId: user.id,
				itemId,
				types: ["material_completed"],
				limit: 1,
			}),
		]);
		if (!row) throw notFound("Материал не найден");
		// Recorded once per student and material; reopening (or a refetch) changes nothing.
		await recordEvent(db, {
			type: "material_opened",
			actorId: user.id,
			itemId,
			payload: {},
			idempotencyKey: `material_opened:${user.id}:${itemId}`,
		});
		return c.json<StudentMaterialResponse>({
			material: {
				id: itemId,
				courseId: item.courseId,
				title: row.title,
				body: row.body,
				attachments: files.filter((file) => !isInlineImage(file.content_type)).map(toMaterialFile),
			},
			completed: completed.length > 0,
		});
	})
	/**
	 * The page calls this once the student has scrolled past MATERIAL_SCROLL_THRESHOLD of the text
	 * (or right away when the whole text fits on screen). Completion is stored once per student.
	 */
	.post("/materials/:itemId/complete", async (c) => {
		const user = currentUser(c);
		const itemId = c.req.param("itemId");
		await readableMaterial(c.env.DB, user.id, itemId);
		await recordEvent(c.env.DB, {
			type: "material_completed",
			actorId: user.id,
			itemId,
			payload: {},
			idempotencyKey: `material_completed:${user.id}:${itemId}`,
		});
		// A studied material can complete a module: grant its rewards now, not at the next cabinet visit.
		await gamification(c.env.DB, user.id);
		return c.json<CompleteMaterialResponse>({ completed: true });
	})
	.get("/gamification", async (c) =>
		c.json<GamificationResponse>(await gamification(c.env.DB, currentUser(c).id)),
	)
	.get("/courses/:courseId/progress", async (c) => {
		const courseId = c.req.param("courseId");
		if (!(await studentCanAccessCourse(c.env.DB, currentUser(c).id, courseId))) throw notFound();
		return c.json<StudentProgressResponse>(
			await studentProgress(c.env.DB, currentUser(c).id, courseId),
		);
	})
	.get("/courses", async (c) => {
		const user = currentUser(c);
		const { results } = await c.env.DB.prepare(
			`SELECT c.id, c.title, c.description FROM courses c
			 JOIN group_courses gc ON gc.course_id = c.id
			 JOIN group_students gs ON gs.group_id = gc.group_id
			 WHERE gs.student_id = ?
			 ORDER BY c.title`,
		)
			.bind(user.id)
			.all<CourseRow>();
		return c.json<StudentCoursesResponse>({ courses: results.map(toCourseSummary) });
	})
	.get("/courses/:courseId", async (c) => {
		const user = currentUser(c);
		const courseId = c.req.param("courseId");
		if (!(await studentCanAccessCourse(c.env.DB, user.id, courseId))) {
			throw notFound("Курс не найден");
		}
		const course = await loadCourseOutline(c.env.DB, courseId, { publishedOnly: true });
		if (!course) throw notFound("Курс не найден");
		return c.json<CourseOutlineResponse>({ course });
	});
