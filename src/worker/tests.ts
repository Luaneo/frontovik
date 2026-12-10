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

/**
 * A test can be published only with at least one question, and with programming questions only
 * where a code runner is configured (`canJudge`): without one the students couldn't submit it.
 * Answers 400 otherwise.
 */
export async function assertTestPublishable(
	db: D1Database,
	itemId: string,
	canJudge: boolean,
): Promise<void> {
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS questions, COALESCE(SUM(q.type = 'code'), 0) AS programs
			 FROM test_questions tq JOIN questions q ON q.id = tq.question_id
			 WHERE tq.item_id = ?`,
		)
		.bind(itemId)
		.first<{ questions: number; programs: number }>();
	if (!row || row.questions === 0) throw new HttpError(400, "bad_request", EMPTY_TEST_MESSAGE);
	if (row.programs > 0 && !canJudge) throw new HttpError(400, "bad_request", NO_JUDGE_MESSAGE);
}

export const EMPTY_TEST_MESSAGE = "Добавьте в тест хотя бы один вопрос, чтобы опубликовать его.";
export const NO_JUDGE_MESSAGE =
	"В тесте есть задачи с программой, а проверка программ на этом сервере не настроена. Уберите их или оставьте тест черновиком.";
