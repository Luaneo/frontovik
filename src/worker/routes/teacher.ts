import type { GroupResultsResponse } from "../../shared/analytics.ts";
import { groupResults } from "../analytics.ts";
import { teacherCanSeeGroupCourse } from "../access.ts";
import { Hono } from "hono";
import type {
	CourseOutlineResponse,
	TeacherGroup,
	TeacherOverviewResponse,
} from "../../shared/api.ts";
import { teacherCanViewCourse } from "../access.ts";
import { teacherAuthoringRoutes } from "./teacher-authoring.ts";
import { teacherTestRoutes } from "./teacher-tests.ts";
import { type CourseRow, loadCourseOutline, toCourseSummary } from "../db/outline.ts";
import { notFound } from "../http.ts";
import { currentUser, requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

interface GroupRow {
	id: string;
	name: string;
	student_count: number;
}

interface GroupCourseRow extends CourseRow {
	group_id: string;
}

export const teacherRoutes = new Hono<AppEnv>()
	.use(requireRole("teacher"))
	.route("/", teacherAuthoringRoutes)
	.route("/", teacherTestRoutes)
	.get("/groups/:groupId/courses/:courseId/results", async (c) => {
		const { groupId, courseId } = c.req.param();
		if (!(await teacherCanSeeGroupCourse(c.env.DB, currentUser(c).id, groupId, courseId))) {
			throw notFound();
		}
		return c.json<GroupResultsResponse>(await groupResults(c.env.DB, groupId, courseId));
	})
	.get("/overview", async (c) => {
		const user = currentUser(c);
		const db = c.env.DB;
		const [groups, groupCourses, owned] = await db.batch([
			db
				.prepare(
					`SELECT g.id, g.name,
						(SELECT count(*) FROM group_students gs WHERE gs.group_id = g.id) AS student_count
					 FROM groups g JOIN group_teachers gt ON gt.group_id = g.id
					 WHERE gt.teacher_id = ? ORDER BY g.name`,
				)
				.bind(user.id),
			db
				.prepare(
					`SELECT gc.group_id, c.id, c.title, c.description
					 FROM group_courses gc
					 JOIN group_teachers gt ON gt.group_id = gc.group_id
					 JOIN courses c ON c.id = gc.course_id
					 WHERE gt.teacher_id = ? ORDER BY c.title`,
				)
				.bind(user.id),
			db
				.prepare("SELECT id, title, description FROM courses WHERE owner_id = ? ORDER BY title")
				.bind(user.id),
		]);

		const coursesByGroup = Map.groupBy(
			(groupCourses?.results ?? []) as GroupCourseRow[],
			(row) => row.group_id,
		);
		const result: TeacherGroup[] = ((groups?.results ?? []) as GroupRow[]).map((group) => ({
			id: group.id,
			name: group.name,
			studentCount: group.student_count,
			courses: (coursesByGroup.get(group.id) ?? []).map(toCourseSummary),
		}));
		return c.json<TeacherOverviewResponse>({
			groups: result,
			ownedCourses: ((owned?.results ?? []) as CourseRow[]).map(toCourseSummary),
		});
	})
	.get("/courses/:courseId", async (c) => {
		const user = currentUser(c);
		const courseId = c.req.param("courseId");
		if (!(await teacherCanViewCourse(c.env.DB, user.id, courseId))) {
			throw notFound("Курс не найден");
		}
		const course = await loadCourseOutline(c.env.DB, courseId, { publishedOnly: false });
		if (!course) throw notFound("Курс не найден");
		return c.json<CourseOutlineResponse>({ course });
	});
