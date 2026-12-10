import type { CourseOutline } from "./api.ts";
import type { CourseProgress, TestSummary } from "./analytics.ts";
import type { LearningEvent } from "./events.ts";
export const progressBand = (percent: number): "danger" | "warning" | "success" =>
	percent < 50 ? "danger" : percent < 80 ? "warning" : "success";
export const percentage = (done: number, total: number) =>
	total ? Math.round((done / total) * 100) : 0;
/** One rule for student progress, group reports, awards and the admin dashboard.
 * Only published items count. Passing any attempt completes a test permanently.
 * Empty courses/modules are not complete. */
export function calculateProgress(course: CourseOutline, history: LearningEvent[]): CourseProgress {
	const events = history.filter((e) => e.courseId === course.id);
	const modules = course.modules.map((module) => {
		const items = module.items
			.filter((item) => item.published)
			.map((item) => {
				const relevant = events.filter((e) => e.itemId === item.id);
				const seen = new Set<string>();
				const attempts = relevant
					.flatMap((e) => {
						if (e.type !== "test_graded" || seen.has(e.payload.attemptId)) return [];
						seen.add(e.payload.attemptId);
						return [
							{
								...e.payload,
								percent: percentage(e.payload.score, e.payload.maxScore),
								createdAt: e.createdAt,
							},
						];
					})
					.sort(
						(a, b) => a.createdAt.localeCompare(b.createdAt) || a.attemptNumber - b.attemptNumber,
					);
				const started = new Set(
					relevant.flatMap((e) =>
						e.type === "test_started" || e.type === "test_submitted" || e.type === "test_graded"
							? [e.payload.attemptId]
							: [],
					),
				);
				return {
					id: item.id,
					title: item.title,
					kind: item.kind,
					done:
						item.kind === "material"
							? relevant.some((e) => e.type === "material_completed")
							: attempts.some((a) => a.passed),
					attemptsUsed: started.size,
					attempts,
				};
			});
		const completed = items.filter((i) => i.done).length;
		return {
			id: module.id,
			title: module.title,
			complete: items.length > 0 && completed === items.length,
			completed,
			total: items.length,
			percent: percentage(completed, items.length),
			items,
		};
	});
	const total = modules.reduce((sum, m) => sum + m.total, 0);
	const completed = modules.reduce((sum, m) => sum + m.completed, 0);
	const activity = events
		.filter((e) => e.type !== "achievement_granted")
		.map((e) => e.createdAt)
		.sort();
	return {
		courseId: course.id,
		total,
		completed,
		percent: percentage(completed, total),
		complete: total > 0 && total === completed,
		lastActivity: activity.at(-1) ?? null,
		modules,
	};
}
export function summarizeTests(progress: CourseProgress[]): TestSummary {
	const attempts = progress.flatMap((p) =>
		p.modules.flatMap((m) => m.items.flatMap((i) => i.attempts)),
	);
	return {
		attempts: attempts.length,
		passed: attempts.filter((a) => a.passed).length,
		averageScore: attempts.length
			? Math.round(attempts.reduce((sum, a) => sum + a.percent, 0) / attempts.length)
			: 0,
	};
}
