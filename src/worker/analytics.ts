import type {
	CourseProgress,
	DashboardResponse,
	GroupResultsResponse,
	QuestionStatistic,
} from "../shared/analytics.ts";
import { calculateProgress, percentage, summarizeTests } from "../shared/progress.ts";
import { loadCourseOutline } from "./db/outline.ts";
import { listEvents } from "./events.ts";
import { notFound } from "./http.ts";
import { questionPrompts } from "./questions.ts";
/** Read the complete history; the API helper's default 1000 cap must not truncate reports. */
export async function historyFor(
	db: D1Database,
	filter: { actorId?: string; courseId?: string } = {},
) {
	return listEvents(db, { ...filter, limit: -1 });
}
export async function studentProgress(db: D1Database, actorId: string, courseId: string) {
	const course = await loadCourseOutline(db, courseId, { publishedOnly: true });
	if (!course) throw notFound("Курс не найден");
	return {
		course,
		progress: calculateProgress(course, await historyFor(db, { actorId, courseId })),
	};
}
export async function groupResults(
	db: D1Database,
	groupId: string,
	courseId: string,
): Promise<GroupResultsResponse> {
	const group = await db
		.prepare(
			"SELECT g.id, g.name FROM groups g JOIN group_courses gc ON gc.group_id=g.id WHERE g.id=? AND gc.course_id=?",
		)
		.bind(groupId, courseId)
		.first<{ id: string; name: string }>();
	const course = await loadCourseOutline(db, courseId, { publishedOnly: true });
	if (!group || !course) throw notFound();
	const { results: users } = await db
		.prepare(
			"SELECT u.id,u.login,u.full_name AS fullName FROM users u JOIN group_students gs ON gs.student_id=u.id WHERE gs.group_id=? AND u.role='student' AND u.is_active=1 ORDER BY u.full_name,u.id",
		)
		.bind(groupId)
		.all<{ id: string; login: string; fullName: string }>();
	const history = await historyFor(db, { courseId });
	const students = users.map((user) => ({
		user,
		progress: calculateProgress(
			course,
			history.filter((e) => e.actorId === user.id),
		),
	}));
	const userIds = new Set(users.map((u) => u.id));
	const items = new Map(
		course.modules.flatMap((m) =>
			m.items.filter((i) => i.kind === "test").map((i) => [i.id, i.title] as const),
		),
	);
	const stats = new Map<
		string,
		{ itemId: string; testTitle: string; questionId: string; responses: number; correct: number }
	>();
	const attempts = new Set<string>();
	for (const e of history) {
		if (e.type !== "test_graded" || !userIds.has(e.actorId) || !e.itemId || !items.has(e.itemId))
			continue;
		const key = `${e.actorId}:${e.payload.attemptId}`;
		if (attempts.has(key)) continue;
		attempts.add(key);
		for (const q of e.payload.questions) {
			const id = `${e.itemId}:${q.questionId}`;
			const row = stats.get(id) ?? {
				itemId: e.itemId,
				testTitle: items.get(e.itemId)!,
				questionId: q.questionId,
				responses: 0,
				correct: 0,
			};
			row.responses++;
			if (q.maxPoints > 0 && q.pointsEarned >= q.maxPoints) row.correct++;
			stats.set(id, row);
		}
	}
	const prompts = await questionPrompts(db, [
		...new Set([...stats.values()].map((q) => q.questionId)),
	]);
	const questions: QuestionStatistic[] = [...stats.values()].map((q) => ({
		itemId: q.itemId,
		testTitle: q.testTitle,
		questionId: q.questionId,
		prompt: prompts.get(q.questionId) ?? null,
		responses: q.responses,
		correctPercent: percentage(q.correct, q.responses),
		hardest: false,
	}));
	// Nothing is "hard" when everyone answered everything right.
	const minimum = Math.min(...questions.map((q) => q.correctPercent));
	for (const q of questions) q.hardest = q.correctPercent === minimum && minimum < 100;
	questions.sort(
		(a, b) => a.correctPercent - b.correctPercent || a.questionId.localeCompare(b.questionId),
	);
	return {
		group,
		course: { id: course.id, title: course.title },
		students,
		averageProgress: students.length
			? Math.round(students.reduce((s, u) => s + u.progress.percent, 0) / students.length)
			: 0,
		tests: summarizeTests(students.map((s) => s.progress)),
		questions,
	};
}
export async function dashboard(db: D1Database): Promise<DashboardResponse> {
	const [groupResult, countResult, assignmentResult, studentCountResult] = await db.batch([
		db.prepare("SELECT id,name FROM groups ORDER BY name"),
		db.prepare("SELECT role,count(*) AS count FROM users WHERE is_active=1 GROUP BY role"),
		db.prepare("SELECT group_id,course_id FROM group_courses"),
		db.prepare(
			"SELECT gs.group_id,count(*) AS count FROM group_students gs JOIN users u ON u.id=gs.student_id WHERE u.is_active=1 AND u.role='student' GROUP BY gs.group_id",
		),
	]);
	const groups = groupResult?.results ?? [];
	const counts = countResult?.results ?? [];
	const assignments = assignmentResult?.results ?? [];
	const studentCounts = new Map(
		((studentCountResult?.results ?? []) as { group_id: string; count: number }[]).map((r) => [
			r.group_id,
			r.count,
		]),
	);
	const rows: DashboardResponse["groups"] = [];
	const allProgress: CourseProgress[] = [];
	for (const group of groups as { id: string; name: string }[]) {
		const reports = [];
		for (const a of assignments as { group_id: string; course_id: string }[])
			if (a.group_id === group.id) reports.push(await groupResults(db, group.id, a.course_id));
		const progress = reports.flatMap((r) => r.students.map((s) => s.progress));
		allProgress.push(...progress);
		rows.push({
			...group,
			studentCount: studentCounts.get(group.id) ?? 0,
			averageProgress: progress.length
				? Math.round(progress.reduce((s, p) => s + p.percent, 0) / progress.length)
				: 0,
			tests: summarizeTests(progress),
		});
	}
	const activity = new Map<string, number>();
	for (const e of await historyFor(db))
		if (e.type !== "achievement_granted") {
			const date = e.createdAt.slice(0, 10);
			activity.set(date, (activity.get(date) ?? 0) + 1);
		}
	const roleCounts = counts as { role: string; count: number }[];
	return {
		studentCount: roleCounts.find((r) => r.role === "student")?.count ?? 0,
		teacherCount: roleCounts.find((r) => r.role === "teacher")?.count ?? 0,
		groupCount: rows.length,
		groups: rows,
		tests: summarizeTests(allProgress),
		activity: [...activity]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([date, count]) => ({ date, count })),
	};
}
