import type { GamificationResponse } from "../shared/analytics.ts";
import { ACHIEVEMENTS, GAME_RULES, levelOf, testRewards } from "../shared/gamification.ts";
import { calculateProgress } from "../shared/progress.ts";
import { historyFor } from "./analytics.ts";
import { loadCourseOutline } from "./db/outline.ts";
import { recordEvent } from "./events.ts";
/** Reconcile durable awards from events: right after a graded test or a studied material, and
 * again on cabinet reads. Unique keys prevent duplicate awards across retries/concurrent requests;
 * achievement events are repaired after interrupted reads. */
export async function gamification(db: D1Database, userId: string): Promise<GamificationResponse> {
	const history = await historyFor(db, { actorId: userId });
	const courseIds = [...new Set(history.flatMap((e) => (e.courseId ? [e.courseId] : [])))].sort();
	const writes: D1PreparedStatement[] = [];
	const award = (courseId: string, reason: string, subject: string, points: number) =>
		writes.push(
			db
				.prepare(
					"INSERT OR IGNORE INTO point_ledger(id,user_id,course_id,reason,points) VALUES(?,?,?,?,?)",
				)
				.bind(`${userId}:${reason}:${subject}`, userId, courseId, reason, points),
		);
	const achievement = (courseId: string, id: string) =>
		writes.push(
			db
				.prepare(
					"INSERT OR IGNORE INTO achievements(user_id,achievement_id,course_id) VALUES(?,?,?)",
				)
				.bind(userId, id, courseId),
		);
	const courses = await Promise.all(
		courseIds.map((courseId) => loadCourseOutline(db, courseId, { publishedOnly: true })),
	);
	for (const [index, courseId] of courseIds.entries()) {
		const course = courses[index];
		if (!course) continue;
		const progress = calculateProgress(course, history);
		for (const module of progress.modules) {
			for (const item of module.items) {
				if (item.kind !== "test") continue;
				const rewards = testRewards(item.attempts);
				if (rewards.passed) award(courseId, "test_passed", item.id, GAME_RULES.testPassed);
				if (rewards.firstAttempt)
					award(courseId, "first_attempt", item.id, GAME_RULES.firstAttempt);
				for (const id of rewards.achievements) achievement(courseId, id);
			}
			if (module.complete) {
				award(courseId, "module_completed", module.id, GAME_RULES.moduleCompleted);
				achievement(courseId, "first_module");
			}
		}
		if (progress.complete) achievement(courseId, "course_completed");
	}
	// Keep batches bounded for D1. All inserts are independently idempotent.
	for (let i = 0; i < writes.length; i += 50) await db.batch(writes.slice(i, i + 50));
	const { results: earned } = await db
		.prepare("SELECT achievement_id,course_id,earned_at FROM achievements WHERE user_id=?")
		.bind(userId)
		.all<{ achievement_id: string; course_id: string; earned_at: string }>();
	for (const a of earned)
		await recordEvent(db, {
			type: "achievement_granted",
			actorId: userId,
			courseId: a.course_id,
			idempotencyKey: `achievement:${userId}:${a.achievement_id}`,
			payload: { achievementId: a.achievement_id },
		});
	const total = await db
		.prepare("SELECT COALESCE(sum(points),0) AS points FROM point_ledger WHERE user_id=?")
		.bind(userId)
		.first<{ points: number }>();
	const points = total?.points ?? 0;
	return {
		points,
		...levelOf(points),
		achievements: ACHIEVEMENTS.map((a) => ({
			...a,
			earnedAt: earned.find((e) => e.achievement_id === a.id)?.earned_at ?? null,
		})),
	};
}
