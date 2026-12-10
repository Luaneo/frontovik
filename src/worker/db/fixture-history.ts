import { hashPassword } from "../auth/password.ts";
import { recordEvent } from "../events.ts";
/** Explicit local/demo fixture, never part of ordinary seed or production requests.
 * Fixed dates, actors, attempts and keys make repeated runs semantically identical. */
export async function seedFixtureHistory(db: D1Database): Promise<void> {
	const password = await hashPassword("student123");
	const names = [
		"Петров Алексей",
		"Смирнова Анна",
		"Кузнецов Максим",
		"Попова Мария",
		"Соколов Артём",
		"Васильева София",
		"Новиков Илья",
		"Морозова Ева",
		"Фёдоров Михаил",
		"Волкова Полина",
	];
	for (let index = 0; index < 10; index++) {
		const n = index + 1,
			actorId = `usr_student${n}`;
		await db.batch([
			db
				.prepare(
					"INSERT OR IGNORE INTO users(id,login,full_name,role,password_hash) VALUES(?,?,?,'student',?)",
				)
				.bind(actorId, `student${n}`, names[index]!, password),
			db
				.prepare("INSERT OR IGNORE INTO group_students(group_id,student_id) VALUES(?,?)")
				.bind("grp_ivt101", actorId),
		]);
		const materialIds = ["itm_intro_1_1", "itm_intro_2_1", "itm_intro_2_2"];
		const completed = n === 1 ? 3 : (n - 1) % 4;
		for (let m = 0; m < completed; m++)
			await recordEvent(
				db,
				{
					type: "material_completed",
					actorId,
					itemId: materialIds[m]!,
					idempotencyKey: `fixture:material:${actorId}:${m}`,
					payload: {},
				},
				{ createdAt: `2026-09-${String(1 + m).padStart(2, "0")}T09:00:00.000Z` },
			);
		if (n === 10) continue;
		for (let t = 0; t < 2; t++) {
			const itemId = t === 0 ? "itm_intro_1_2" : "itm_intro_2_3";
			const attemptCount = n % 3 === 0 ? 2 : 1;
			for (let a = 1; a <= attemptCount; a++) {
				const passed = n === 1 || a === 2 || (n % 2 === 0 && t === 0);
				const score = n === 1 ? 2 : passed ? 2 : 1;
				const attemptId = `fixture:${actorId}:${itemId}:${a}`;
				const date = `2026-09-${String(4 + t * 3 + a).padStart(2, "0")}`;
				await recordEvent(
					db,
					{
						type: "test_started",
						actorId,
						itemId,
						idempotencyKey: `${attemptId}:started`,
						payload: { attemptId, attemptNumber: a },
					},
					{ createdAt: `${date}T09:00:00.000Z` },
				);
				await recordEvent(
					db,
					{
						type: "test_graded",
						actorId,
						itemId,
						idempotencyKey: `${attemptId}:graded`,
						payload: {
							attemptId,
							attemptNumber: a,
							score,
							maxScore: 2,
							passed,
							questions: [
								{ questionId: `${itemId}:q1`, pointsEarned: 1, maxPoints: 1 },
								{ questionId: `${itemId}:q2`, pointsEarned: score - 1, maxPoints: 1 },
							],
						},
					},
					{ createdAt: `${date}T09:05:00.000Z` },
				);
			}
		}
	}
}
