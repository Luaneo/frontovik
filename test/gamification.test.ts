import { env } from "cloudflare:workers";
import { it, expect } from "vitest";
import { gamification } from "../src/worker/gamification.ts";
import { seedFixtureHistory } from "../src/worker/db/fixture-history.ts";
import { listEvents, recordEvent } from "../src/worker/events.ts";
import { apiRequest, signInDemo } from "./helpers.ts";
it("awards each test/module/achievement once across replays and concurrent cabinet reads", async () => {
	await seedFixtureHistory(env.DB);
	const actorId = "usr_student1";
	const first = await gamification(env.DB, actorId);
	expect(first).toMatchObject({ points: 210, level: 3, levelProgress: 10, pointsToNextLevel: 90 });
	expect(first.achievements.every((a) => a.earnedAt)).toBe(true);
	await recordEvent(env.DB, {
		type: "test_graded",
		actorId,
		itemId: "itm_intro_1_2",
		idempotencyKey: "repeat-pass",
		payload: {
			attemptId: "repeat-pass",
			attemptNumber: 2,
			score: 2,
			maxScore: 2,
			passed: true,
			questions: [],
		},
	});
	const repeats = await Promise.all([gamification(env.DB, actorId), gamification(env.DB, actorId)]);
	expect(repeats).toEqual([first, first]);
	const events = await listEvents(env.DB, { actorId, types: ["achievement_granted"] });
	expect(events).toHaveLength(4);
	const grades = await listEvents(env.DB, { actorId, types: ["test_graded"] });
	expect(grades.every((e) => e.type === "test_graded" && e.payload.score === 2)).toBe(true);
	const cookie = await signInDemo("student1");
	expect(
		await (await apiRequest("/student/gamification?actorId=usr_student10", { cookie })).json(),
	).toEqual(first);
	expect(
		(await apiRequest("/student/gamification", { cookie: await signInDemo("teacher") })).status,
	).toBe(403);
});
it("new students see locked achievements and level 1", async () => {
	const result = await gamification(env.DB, "usr_student10");
	expect(result.points).toBe(0);
	expect(result.level).toBe(1);
	expect(result.achievements.every((a) => a.earnedAt === null)).toBe(true);
});
