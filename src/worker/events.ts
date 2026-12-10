/**
 * The only way to read or write the learning-activity log. See src/shared/events.ts for the contract.
 * There is deliberately no HTTP endpoint that records events: producers call recordEvent() from
 * server-side code after the action they describe has succeeded.
 */
import {
	EVENT_VERSION,
	type EventType,
	type LearningEvent,
	type LearningEventInput,
} from "../shared/events.ts";

export interface RecordResult {
	/** false when an event with the same idempotency key already existed. */
	recorded: boolean;
	id: string;
}

export async function recordEvent(
	db: D1Database,
	event: LearningEventInput,
	options: { createdAt?: string } = {},
): Promise<RecordResult> {
	let courseId = event.courseId ?? null;
	let moduleId: string | null = null;
	if (event.itemId) {
		const subject = await db
			.prepare(
				`SELECT m.id AS module_id, m.course_id FROM items i
				 JOIN modules m ON m.id = i.module_id WHERE i.id = ?`,
			)
			.bind(event.itemId)
			.first<{ module_id: string; course_id: string }>();
		if (!subject) throw new Error(`recordEvent: unknown item ${event.itemId}`);
		moduleId = subject.module_id;
		courseId = subject.course_id;
	}

	const id = crypto.randomUUID();
	const result = await db
		.prepare(
			`INSERT INTO events
				(id, type, version, actor_id, course_id, module_id, item_id, payload, idempotency_key, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (idempotency_key) DO NOTHING`,
		)
		.bind(
			id,
			event.type,
			EVENT_VERSION,
			event.actorId,
			courseId,
			moduleId,
			event.itemId ?? null,
			JSON.stringify(event.payload),
			event.idempotencyKey,
			options.createdAt ?? new Date().toISOString(),
		)
		.run();

	if (result.meta.changes > 0) return { recorded: true, id };
	const existing = await db
		.prepare("SELECT id FROM events WHERE idempotency_key = ?")
		.bind(event.idempotencyKey)
		.first<{ id: string }>();
	return { recorded: false, id: existing?.id ?? id };
}

export interface EventFilter {
	actorId?: string;
	courseId?: string;
	itemId?: string;
	types?: readonly EventType[];
	/** ISO timestamp, inclusive. */
	since?: string;
	/** Default 1000. Results are ordered oldest first. */
	limit?: number;
}

interface EventRow {
	id: string;
	type: EventType;
	version: number;
	actor_id: string;
	course_id: string | null;
	module_id: string | null;
	item_id: string | null;
	payload: string;
	created_at: string;
}

export async function listEvents(
	db: D1Database,
	filter: EventFilter = {},
): Promise<LearningEvent[]> {
	const where: string[] = [];
	const params: (string | number)[] = [];
	if (filter.actorId) {
		where.push("actor_id = ?");
		params.push(filter.actorId);
	}
	if (filter.courseId) {
		where.push("course_id = ?");
		params.push(filter.courseId);
	}
	if (filter.itemId) {
		where.push("item_id = ?");
		params.push(filter.itemId);
	}
	if (filter.types && filter.types.length > 0) {
		where.push(`type IN (${filter.types.map(() => "?").join(", ")})`);
		params.push(...filter.types);
	}
	if (filter.since) {
		where.push("created_at >= ?");
		params.push(filter.since);
	}
	params.push(filter.limit ?? 1000);

	const { results } = await db
		.prepare(
			`SELECT id, type, version, actor_id, course_id, module_id, item_id, payload, created_at
			 FROM events ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
			 ORDER BY created_at, id LIMIT ?`,
		)
		.bind(...params)
		.all<EventRow>();

	return results.map(
		(row) =>
			({
				id: row.id,
				type: row.type,
				version: row.version,
				actorId: row.actor_id,
				courseId: row.course_id,
				moduleId: row.module_id,
				itemId: row.item_id,
				payload: JSON.parse(row.payload),
				createdAt: row.created_at,
			}) as LearningEvent,
	);
}

/**
 * Whether any learning activity refers to this item or module (it then can't be deleted: the
 * events' foreign keys point at it). A statement, so callers can put it in a `db.batch`; the
 * result has one row when there is activity.
 */
export function activityExists(
	db: D1Database,
	subject: { itemId: string } | { moduleId: string },
): D1PreparedStatement {
	return "itemId" in subject
		? db.prepare("SELECT 1 AS found FROM events WHERE item_id = ? LIMIT 1").bind(subject.itemId)
		: db
				.prepare("SELECT 1 AS found FROM events WHERE module_id = ? LIMIT 1")
				.bind(subject.moduleId);
}
