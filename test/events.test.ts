import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { EVENT_VERSION, type LearningEventInput } from "../src/shared/events.ts";
import { listEvents, recordEvent } from "../src/worker/events.ts";
import { apiRequest, signInDemo } from "./helpers.ts";

describe("learning-activity event log", () => {
	it("records an event and derives course and module from the item", async () => {
		const result = await recordEvent(env.DB, {
			type: "material_completed",
			actorId: "usr_student1",
			itemId: "itm_intro_2_1",
			idempotencyKey: "material_completed:usr_student1:itm_intro_2_1",
			payload: {},
		});
		expect(result.recorded).toBe(true);

		const [event] = await listEvents(env.DB, {
			actorId: "usr_student1",
			types: ["material_completed"],
		});
		expect(event).toMatchObject({
			id: result.id,
			type: "material_completed",
			version: EVENT_VERSION,
			actorId: "usr_student1",
			courseId: "crs_intro",
			moduleId: "mod_intro_2",
			itemId: "itm_intro_2_1",
			payload: {},
		});
	});

	it("is idempotent per idempotency key", async () => {
		const input: LearningEventInput = {
			type: "test_graded",
			actorId: "usr_student2",
			itemId: "itm_intro_1_2",
			idempotencyKey: "test_graded:attempt_1",
			payload: {
				attemptId: "attempt_1",
				attemptNumber: 1,
				score: 8,
				maxScore: 10,
				passed: true,
				questions: [{ questionId: "q1", pointsEarned: 8, maxPoints: 10 }],
			},
		};
		const first = await recordEvent(env.DB, input);
		const second = await recordEvent(env.DB, input);
		expect(second).toEqual({ recorded: false, id: first.id });

		const events = await listEvents(env.DB, { itemId: "itm_intro_1_2" });
		expect(events).toHaveLength(1);
		const [event] = events;
		expect(event?.type === "test_graded" && event.payload.questions[0]?.pointsEarned).toBe(8);
	});

	it("records course-scoped events without an item", async () => {
		await recordEvent(env.DB, {
			type: "achievement_granted",
			actorId: "usr_student1",
			courseId: "crs_intro",
			idempotencyKey: "achievement_granted:usr_student1:course_completed:crs_intro",
			payload: { achievementId: "course_completed" },
		});
		const [event] = await listEvents(env.DB, { types: ["achievement_granted"] });
		expect(event).toMatchObject({ courseId: "crs_intro", moduleId: null, itemId: null });
	});

	it("refuses events about unknown items", async () => {
		await expect(
			recordEvent(env.DB, {
				type: "material_opened",
				actorId: "usr_student1",
				itemId: "itm_missing",
				idempotencyKey: "material_opened:x",
				payload: {},
			}),
		).rejects.toThrow(/unknown item/);
	});

	it("has no HTTP endpoint for writing events", async () => {
		const cookie = await signInDemo("student1");
		const response = await apiRequest("/events", {
			cookie,
			body: { type: "test_graded", payload: { score: 100 } },
		});
		expect(response.status).toBe(404);
	});
});
