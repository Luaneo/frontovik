/**
 * Helpers for the teacher's editing routes (course authoring and the test builder): resolve a
 * course, module or item the teacher owns through access.ts, or answer 404.
 */
import { teacherOwnedItem, teacherOwnedModule, teacherOwnsCourse } from "./access.ts";
import { notFound } from "./http.ts";

export async function ownedCourse(
	db: D1Database,
	teacherId: string,
	courseId: string,
): Promise<void> {
	if (!(await teacherOwnsCourse(db, teacherId, courseId))) throw notFound("Курс не найден");
}

export async function ownedModule(db: D1Database, teacherId: string, moduleId: string) {
	const module = await teacherOwnedModule(db, teacherId, moduleId);
	if (!module) throw notFound("Модуль не найден");
	return module;
}

export async function ownedItem(db: D1Database, teacherId: string, itemId: string) {
	const item = await teacherOwnedItem(db, teacherId, itemId);
	if (!item) throw notFound("Элемент курса не найден");
	return item;
}

/** Inserts a new draft item at the end of a module. Students see it only once it's published. */
export function insertDraftItem(
	db: D1Database,
	id: string,
	moduleId: string,
	kind: "material" | "test",
	itemTitle: string,
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO items (id, module_id, kind, title, position, published)
			 VALUES (?1, ?2, ?3, ?4, COALESCE((SELECT MAX(position) FROM items WHERE module_id = ?2), 0) + 1, 0)`,
		)
		.bind(id, moduleId, kind, itemTitle);
}
