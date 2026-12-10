import type { StudentProgressResponse, GamificationResponse } from "../../shared/analytics.ts";
import { studentProgress } from "../analytics.ts";
import { gamification } from "../gamification.ts";
import { Hono } from "hono";
import type { CourseOutlineResponse, StudentCoursesResponse } from "../../shared/api.ts";
import { studentCanAccessCourse } from "../access.ts";
import { type CourseRow, loadCourseOutline, toCourseSummary } from "../db/outline.ts";
import { notFound } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

export const studentRoutes = new Hono<AppEnv>()
	.use(requireRole("student"))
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
