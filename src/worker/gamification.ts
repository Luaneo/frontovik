import type { GamificationResponse } from "../shared/analytics.ts";
import { ACHIEVEMENTS, GAME_RULES } from "../shared/gamification.ts";
import { calculateProgress } from "../shared/progress.ts";
import { historyFor } from "./analytics.ts";
import { loadCourseOutline } from "./db/outline.ts";
import { recordEvent } from "./events.ts";
/** Reconcile durable awards from events on cabinet reads. Unique keys prevent duplicate awards
 * across retries/concurrent requests; achievement events are repaired after interrupted reads. */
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
	for (const courseId of courseIds) {
		const course = await loadCourseOutline(db, courseId, { publishedOnly: true });
		if (!course) continue;
		const progress = calculateProgress(course, history);
		for (const module of progress.modules) {
			for (const item of module.items) {
				if (item.kind !== "test") continue;
				if (item.attempts.some((a) => a.passed)) {
					award(courseId, "test_passed", item.id, GAME_RULES.testPassed);
					achievement(courseId, "first_test");
				}
				if (item.attempts.some((a) => a.passed && a.attemptNumber === 1))
					award(courseId, "first_attempt", item.id, GAME_RULES.firstAttempt);
				if (item.attempts.some((a) => a.maxScore > 0 && a.score === a.maxScore))
					achievement(courseId, "flawless");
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
		level: Math.floor(points / GAME_RULES.pointsPerLevel) + 1,
		levelProgress: points % GAME_RULES.pointsPerLevel,
		pointsToNextLevel: GAME_RULES.pointsPerLevel - (points % GAME_RULES.pointsPerLevel),
		achievements: ACHIEVEMENTS.map((a) => ({
			...a,
			earnedAt: earned.find((e) => e.achievement_id === a.id)?.earned_at ?? null,
		})),
	};
}
