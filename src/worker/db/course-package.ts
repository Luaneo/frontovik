/**
 * Content packages, format v1 (content/demo-course/README.md): validation and the SQL that imports
 * one course. Runtime-agnostic like seed-data.ts: scripts/db-setup.ts runs it under Node (after
 * scripts/course-package.ts has inlined each `bodyFile`), the tests run it in workerd.
 *
 * A package is imported once per database. Every statement is skipped once the package's row in
 * `content_imports` exists, and that row is written last, so a re-run changes nothing: teachers'
 * edits and deletions survive later deploys. Statements are INSERT OR IGNORE, so a run that stopped
 * halfway (the import may be split into several batches) completes on the next run.
 * Package ids become database ids as is; give every package its own prefix (e.g. `vvp_`).
 */
import { z } from "zod";
import { QUESTION_TYPES, type QuestionDataMap, type QuestionType } from "../../shared/questions.ts";
import {
	MAX_ATTEMPTS_LIMIT,
	MAX_QUESTION_POINTS,
	MAX_TEST_QUESTIONS,
	MAX_TIME_LIMIT_MINUTES,
	type TestQuestion,
} from "../../shared/tests.ts";
import { questionInput } from "../questions.ts";
import type { SeedStatement } from "./seed-data.ts";

const id = z
	.string()
	.regex(/^[a-z0-9_]{1,64}$/, "Идентификатор: строчные латинские буквы, цифры и «_», до 64 знаков");
const title = z.string().trim().min(1).max(200);
const position = z.int().min(1);

/** The type-specific fields of a question; v1 keeps them next to `prompt` instead of in `data`. */
const QUESTION_FIELDS = {
	single_choice: ["options", "correctOptionId"],
	multiple_choice: ["options", "correctOptionIds"],
	text_answer: ["acceptedAnswers"],
	matching: ["left", "right", "correctPairs"],
	code: ["languages", "timeLimitMs", "memoryLimitMb", "tests"],
} as const satisfies { [T in QuestionType]: ReadonlyArray<keyof QuestionDataMap[T]> };

const COMMON_FIELDS = ["id", "type", "prompt", "points", "explanation"];

/** A v1 question, checked with the same schemas as the teacher's question editor. */
const question = z
	.looseObject({
		id,
		type: z.enum(QUESTION_TYPES),
		points: z.int().min(1).max(MAX_QUESTION_POINTS),
	})
	.transform((raw, ctx): TestQuestion => {
		const fields: readonly string[] = QUESTION_FIELDS[raw.type];
		const extra = Object.keys(raw).filter(
			(key) => !COMMON_FIELDS.includes(key) && !fields.includes(key),
		);
		if (extra.length > 0) {
			ctx.addIssue({ code: "custom", message: `Лишние поля вопроса: ${extra.join(", ")}` });
			return z.NEVER;
		}
		const record = raw as Record<string, unknown>;
		const parsed = questionInput.safeParse({
			type: raw.type,
			prompt: record.prompt,
			explanation: record.explanation,
			data: Object.fromEntries(fields.map((field) => [field, record[field]])),
		});
		if (!parsed.success) {
			for (const issue of parsed.error.issues) {
				ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
			}
			return z.NEVER;
		}
		return { ...parsed.data, id: raw.id, points: raw.points } as TestQuestion;
	});

/** Images inside the package would need uploading to FILES; external links (https) are fine. */
const LOCAL_IMAGE = /!\[[^\]]*\]\((?!https?:)[^)]*\)/;

const material = z.strictObject({
	id,
	title,
	position,
	bodyMarkdown: z
		.string()
		.min(1)
		.max(200_000)
		.refine((body) => !LOCAL_IMAGE.test(body), {
			error: "Изображения из пакета импорт пока не поддерживает: используйте внешнюю ссылку",
		}),
});

const test = z.strictObject({
	id,
	title,
	position,
	passPercent: z.int().min(1).max(100),
	maxAttempts: z.int().min(1).max(MAX_ATTEMPTS_LIMIT).nullable().default(null),
	timeLimitMinutes: z.int().min(1).max(MAX_TIME_LIMIT_MINUTES).nullable().default(null),
	showReview: z.boolean().default(false),
	questions: z.array(question).min(1).max(MAX_TEST_QUESTIONS),
});

const courseShape = z.object({
	schemaVersion: z.literal(1),
	id,
	title,
	description: z.string().trim().max(2000),
	language: z.literal("ru"),
	modules: z
		.array(
			z
				.strictObject({
					id,
					title,
					position,
					materials: z.array(material),
					test: test.optional(),
				})
				.refine(
					(module) => consecutive([...module.materials, ...(module.test ? [module.test] : [])]),
					{ error: "Позиции материалов и теста в модуле должны идти подряд с 1" },
				),
		)
		.min(1)
		.refine(consecutive, { error: "Позиции модулей должны идти подряд с 1" }),
});

const coursePackageSchema = courseShape.refine((course) => unique(allIds(course)), {
	error: "Идентификаторы в пакете повторяются",
});

export type CoursePackage = z.output<typeof coursePackageSchema>;

function consecutive(entries: ReadonlyArray<{ position: number }>): boolean {
	const positions = entries.map((entry) => entry.position).sort((a, b) => a - b);
	return positions.length > 0 && positions.every((value, index) => value === index + 1);
}

function unique(values: string[]): boolean {
	return new Set(values).size === values.length;
}

function allIds(course: z.output<typeof courseShape>): string[] {
	return [
		course.id,
		...course.modules.flatMap((module) => [
			module.id,
			...module.materials.map((item) => item.id),
			...(module.test ? [module.test.id, ...module.test.questions.map((q) => q.id)] : []),
		]),
	];
}

/** Validates a package (with bodies inlined); throws one readable error listing every problem. */
export function parseCoursePackage(json: unknown): CoursePackage {
	const result = coursePackageSchema.safeParse(json);
	if (result.success) return result.data;
	throw new Error(
		`Пакет курса не прошёл проверку:\n${result.error.issues
			.map((issue) => `  ${issue.path.join(".") || "(корень)"}: ${issue.message}`)
			.join("\n")}`,
	);
}

export interface CourseImportOptions {
	/** The teacher who owns (and may edit) the course. */
	ownerId: string;
	/** Groups that get the course; missing groups are skipped. */
	groupIds: readonly string[];
}

/** INSERT statements for the whole course, in foreign-key order; the content_imports row is last. */
export function coursePackageStatements(
	course: CoursePackage,
	{ ownerId, groupIds }: CourseImportOptions,
): SeedStatement[] {
	const statements: SeedStatement[] = [];
	const notImported = "NOT EXISTS (SELECT 1 FROM content_imports WHERE package_id = ?)";
	/** Null values are left out, so their columns keep the default (NULL). */
	const insert = (
		table: string,
		row: Record<string, string | number | null>,
		also?: { sql: string; params: string[] },
	) => {
		const columns = Object.entries(row).filter(([, value]) => value !== null) as Array<
			[string, string | number]
		>;
		statements.push({
			sql: `INSERT OR IGNORE INTO ${table} (${columns.map(([name]) => name).join(", ")})
			 SELECT ${columns.map(() => "?").join(", ")} WHERE ${notImported}${also ? ` AND ${also.sql}` : ""}`,
			params: [...columns.map(([, value]) => value), course.id, ...(also?.params ?? [])],
		});
	};

	insert("courses", {
		id: course.id,
		title: course.title,
		description: course.description,
		owner_id: ownerId,
	});
	for (const groupId of groupIds) {
		insert(
			"group_courses",
			{ group_id: groupId, course_id: course.id },
			{ sql: "EXISTS (SELECT 1 FROM groups WHERE id = ?)", params: [groupId] },
		);
	}
	for (const module of course.modules) {
		insert("modules", {
			id: module.id,
			course_id: course.id,
			title: module.title,
			position: module.position,
		});
		for (const item of module.materials) {
			insert("items", {
				id: item.id,
				module_id: module.id,
				kind: "material",
				title: item.title,
				position: item.position,
			});
			insert("materials", { item_id: item.id, body: item.bodyMarkdown });
		}
		const test = module.test;
		if (!test) continue;
		insert("items", {
			id: test.id,
			module_id: module.id,
			kind: "test",
			title: test.title,
			position: test.position,
		});
		insert("tests", {
			item_id: test.id,
			pass_percent: test.passPercent,
			time_limit_minutes: test.timeLimitMinutes,
			max_attempts: test.maxAttempts,
			show_review: test.showReview ? 1 : 0,
		});
		for (const [index, question] of test.questions.entries()) {
			insert("questions", {
				id: question.id,
				course_id: course.id,
				type: question.type,
				prompt: question.prompt,
				data: JSON.stringify(question.data),
				explanation: question.explanation,
			});
			insert("test_questions", {
				item_id: test.id,
				question_id: question.id,
				position: index + 1,
				points: question.points,
			});
		}
	}
	statements.push({
		sql: "INSERT OR IGNORE INTO content_imports (package_id, course_id) VALUES (?, ?)",
		params: [course.id, course.id],
	});
	return statements;
}
