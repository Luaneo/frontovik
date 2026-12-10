import type { CourseOutline, CourseSummary, ItemKind, OutlineModule } from "../../shared/api.ts";

export interface CourseRow {
	id: string;
	title: string;
	description: string;
}

export function toCourseSummary(row: CourseRow): CourseSummary {
	return { id: row.id, title: row.title, description: row.description };
}

interface OutlineRow {
	module_id: string;
	module_title: string;
	module_position: number;
	item_id: string | null;
	item_kind: ItemKind | null;
	item_title: string | null;
	item_position: number | null;
	item_published: number | null;
}

/**
 * Loads a course with its ordered modules and items, or null if the course doesn't exist.
 * Callers must check access first (see access.ts).
 */
export async function loadCourseOutline(
	db: D1Database,
	courseId: string,
	options: { publishedOnly: boolean },
): Promise<CourseOutline | null> {
	const [courseResult, outlineResult] = await db.batch([
		db.prepare("SELECT id, title, description FROM courses WHERE id = ?").bind(courseId),
		db
			.prepare(
				`SELECT m.id AS module_id, m.title AS module_title, m.position AS module_position,
					i.id AS item_id, i.kind AS item_kind, i.title AS item_title,
					i.position AS item_position, i.published AS item_published
				 FROM modules m
				 LEFT JOIN items i ON i.module_id = m.id AND (?2 = 0 OR i.published = 1)
				 WHERE m.course_id = ?1
				 ORDER BY m.position, m.id, i.position, i.id`,
			)
			.bind(courseId, options.publishedOnly ? 1 : 0),
	]);
	const course = (courseResult?.results as CourseRow[] | undefined)?.[0];
	if (!course) return null;

	const modules: OutlineModule[] = [];
	for (const row of (outlineResult?.results ?? []) as OutlineRow[]) {
		let module = modules.at(-1);
		if (module?.id !== row.module_id) {
			module = {
				id: row.module_id,
				title: row.module_title,
				position: row.module_position,
				items: [],
			};
			modules.push(module);
		}
		if (row.item_id !== null && row.item_kind !== null) {
			module.items.push({
				id: row.item_id,
				kind: row.item_kind,
				title: row.item_title ?? "",
				position: row.item_position ?? 0,
				published: row.item_published === 1,
			});
		}
	}
	return { ...toCourseSummary(course), modules };
}
