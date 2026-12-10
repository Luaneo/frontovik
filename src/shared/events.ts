/**
 * Learning-activity event contract — the interface between the two lanes.
 *
 * Lane A (learning & testing) PRODUCES these events from server-side code via recordEvent().
 * Lane B (progress, analytics, gamification) CONSUMES them via listEvents() plus the course outline,
 * and never reads Lane A's internal tables.
 *
 * Changing a payload shape is a breaking change: agree on it between both engineers, bump
 * EVENT_VERSION, and keep consumers able to read the previous version.
 */

export const EVENT_VERSION = 1;

export interface QuestionOutcome {
	questionId: string;
	pointsEarned: number;
	maxPoints: number;
}

/** Payload per event type. Subject ids (course/module/item) live on the event itself, not here. */
export interface EventPayloads {
	/** Student opened a material. Subject: the material item. */
	material_opened: Record<string, never>;
	/** Student reached the scroll threshold of a material. Subject: the material item. */
	material_completed: Record<string, never>;
	/** Student started a test attempt. Subject: the test item. */
	test_started: { attemptId: string; attemptNumber: number };
	/** Student submitted a test attempt. Subject: the test item. */
	test_submitted: { attemptId: string; attemptNumber: number };
	/** Server graded an attempt. Subject: the test item. */
	test_graded: {
		attemptId: string;
		attemptNumber: number;
		score: number;
		maxScore: number;
		passed: boolean;
		questions: QuestionOutcome[];
	};
	/** Student earned an achievement. Subject: the course, when the achievement is course-scoped. */
	achievement_granted: { achievementId: string };
}

export type EventType = keyof EventPayloads;

export const EVENT_TYPES = [
	"material_opened",
	"material_completed",
	"test_started",
	"test_submitted",
	"test_graded",
	"achievement_granted",
] as const satisfies readonly EventType[];

interface EventCommon {
	/** The student the event is about. */
	actorId: string;
	/**
	 * Deterministic key that makes recording idempotent, e.g.
	 * `material_completed:<userId>:<itemId>` or `test_graded:<attemptId>`.
	 */
	idempotencyKey: string;
	/** Outline item the event is about; course and module are derived from it. */
	itemId?: string;
	/** Only for events without an item (e.g. a course-scoped achievement). */
	courseId?: string;
}

/** What producers pass to recordEvent(). */
export type LearningEventInput = {
	[T in EventType]: EventCommon & { type: T; payload: EventPayloads[T] };
}[EventType];

/** What consumers get back from listEvents(). */
export type LearningEvent = {
	[T in EventType]: {
		id: string;
		type: T;
		version: number;
		actorId: string;
		courseId: string | null;
		moduleId: string | null;
		itemId: string | null;
		payload: EventPayloads[T];
		createdAt: string;
	};
}[EventType];
