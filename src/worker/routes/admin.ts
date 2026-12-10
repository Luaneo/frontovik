import { dashboard } from "../analytics.ts";
import type { DashboardResponse } from "../../shared/analytics.ts";
import { adminManagementRoutes } from "./admin-management.ts";
import { Hono } from "hono";
import type { AdminOverviewResponse } from "../../shared/api.ts";
import { ROLES, type Role } from "../../shared/roles.ts";
import { requireRole } from "../middleware.ts";
import type { AppEnv } from "../types.ts";

interface RoleCountRow {
	role: Role;
	count: number;
}

interface AdminGroupRow {
	id: string;
	name: string;
	student_count: number;
	teacher_names: string | null;
	course_titles: string | null;
}

interface AdminCourseRow {
	id: string;
	title: string;
	owner_name: string;
	group_count: number;
}

// group_concat separator that can't appear in names.
const SEP = "\u001f";

export const adminRoutes = new Hono<AppEnv>()
	.use(requireRole("admin"))
	.route("/", adminManagementRoutes)
	.get("/dashboard", async (c) => c.json<DashboardResponse>(await dashboard(c.env.DB)))
	.get("/overview", async (c) => {
		const db = c.env.DB;
		const [roleCounts, groups, courses] = await db.batch([
			db.prepare("SELECT role, count(*) AS count FROM users WHERE is_active = 1 GROUP BY role"),
			db.prepare(
				`SELECT g.id, g.name,
				(SELECT count(*) FROM group_students gs WHERE gs.group_id = g.id) AS student_count,
				(SELECT group_concat(u.full_name, '${SEP}') FROM group_teachers gt
					JOIN users u ON u.id = gt.teacher_id WHERE gt.group_id = g.id) AS teacher_names,
				(SELECT group_concat(c.title, '${SEP}') FROM group_courses gc
					JOIN courses c ON c.id = gc.course_id WHERE gc.group_id = g.id) AS course_titles
			 FROM groups g ORDER BY g.name`,
			),
			db.prepare(
				`SELECT c.id, c.title, u.full_name AS owner_name,
				(SELECT count(*) FROM group_courses gc WHERE gc.course_id = c.id) AS group_count
			 FROM courses c JOIN users u ON u.id = c.owner_id ORDER BY c.title`,
			),
		]);

		const userCounts = Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<Role, number>;
		for (const row of (roleCounts?.results ?? []) as RoleCountRow[])
			userCounts[row.role] = row.count;

		const split = (value: string | null): string[] => (value ? value.split(SEP) : []);

		return c.json<AdminOverviewResponse>({
			userCounts,
			groups: ((groups?.results ?? []) as AdminGroupRow[]).map((row) => ({
				id: row.id,
				name: row.name,
				studentCount: row.student_count,
				teacherNames: split(row.teacher_names),
				courseTitles: split(row.course_titles),
			})),
			courses: ((courses?.results ?? []) as AdminCourseRow[]).map((row) => ({
				id: row.id,
				title: row.title,
				ownerName: row.owner_name,
				groupCount: row.group_count,
			})),
		});
	});
