/**
 * Tests on the server (tickets #4–#6): reading stored questions and test settings. Shared by the
 * teacher's builder, course authoring (publishing) and the student's attempts.
 */
import type { QuestionContent } from "../shared/questions.ts";
import type { TestSettings } from "../shared/tests.ts";
import { HttpError } from "./http.ts";

export interface QuestionRow {
	id: string;
	type: QuestionContent["type"];
	prompt: string;
	data: string;
	explanation: string;
}

/** A stored question with its JSON data parsed. The data was validated when it was saved. */
export function parseQuestion(row: QuestionRow) {
	return {
		id: row.id,
		prompt: row.prompt,
		explanation: row.explanation,
		...({ type: row.type, data: JSON.parse(row.data) } as QuestionContent),
	};
}

/** The settings columns of `tests` (NULL = no limit). */
export interface SettingsRow {
	deadline: string | null;
	time_limit_minutes: number | null;
	max_attempts: number | null;
	show_review: number;
}

export function toSettings(row: SettingsRow): TestSettings {
	return {
		deadline: row.deadline,
		timeLimitMinutes: row.time_limit_minutes,
		maxAttempts: row.max_attempts,
		showReview: row.show_review === 1,
	};
}

/** The settings columns of a `tests t` row, as SettingsRow expects them. */
export const SETTINGS_COLUMNS =
	"t.deadline, t.time_limit_minutes, t.max_attempts, COALESCE(t.show_review, 0) AS show_review";

/** A test that has no `tests` row yet: no limits, no review. */
export const NO_SETTINGS: SettingsRow = {
	deadline: null,
	time_limit_minutes: null,
	max_attempts: null,
	show_review: 0,
};

/** A test can be published only with at least one question; answers 400 otherwise. */
export async function assertTestHasQuestions(db: D1Database, itemId: string): Promise<void> {
	const row = await db
		.prepare("SELECT 1 AS found FROM test_questions WHERE item_id = ? LIMIT 1")
		.bind(itemId)
		.first();
	if (!row) throw new HttpError(400, "bad_request", EMPTY_TEST_MESSAGE);
}

export const EMPTY_TEST_MESSAGE = "Добавьте в тест хотя бы один вопрос, чтобы опубликовать его.";
