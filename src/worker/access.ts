/**
 * Server-side access rules. Every route that takes a course/module/item id must call one of these
 * before reading or writing — never rely on the UI hiding links.
 */

/** A student may see a course iff it is assigned to their group. */
export async function studentCanAccessCourse(
	db: D1Database,
	studentId: string,
	courseId: string,
): Promise<boolean> {
	const row = await db
		.prepare(
			`SELECT 1 AS ok FROM group_students gs
			 JOIN group_courses gc ON gc.group_id = gs.group_id
			 WHERE gs.student_id = ? AND gc.course_id = ?`,
		)
		.bind(studentId, courseId)
		.first<{ ok: number }>();
	return row !== null;
}

/** A teacher may view a course they own, or one assigned to a group they teach. */
export async function teacherCanViewCourse(
	db: D1Database,
	teacherId: string,
	courseId: string,
): Promise<boolean> {
	const row = await db
		.prepare(
			`SELECT 1 AS ok FROM courses c
			 WHERE c.id = ?1 AND (
				c.owner_id = ?2
				OR EXISTS (
					SELECT 1 FROM group_courses gc
					JOIN group_teachers gt ON gt.group_id = gc.group_id
					WHERE gc.course_id = c.id AND gt.teacher_id = ?2
				)
			 )`,
		)
		.bind(courseId, teacherId)
		.first<{ ok: number }>();
	return row !== null;
}

/** Only the owning teacher may edit a course (Lane A uses this for authoring). */
export async function teacherOwnsCourse(
	db: D1Database,
	teacherId: string,
	courseId: string,
): Promise<boolean> {
	const row = await db
		.prepare("SELECT 1 AS ok FROM courses WHERE id = ? AND owner_id = ?")
		.bind(courseId, teacherId)
		.first<{ ok: number }>();
	return row !== null;
}

/** The teacher teaches this group and the course is assigned to it: its results are theirs to see. */
export async function teacherCanSeeGroupCourse(
	db: D1Database,
	teacherId: string,
	groupId: string,
	courseId: string,
): Promise<boolean> {
	return (
		(await db
			.prepare(
				`SELECT 1 AS ok FROM group_teachers gt
				 JOIN group_courses gc ON gc.group_id = gt.group_id
				 WHERE gt.group_id = ? AND gt.teacher_id = ? AND gc.course_id = ?`,
			)
			.bind(groupId, teacherId, courseId)
			.first()) !== null
	);
}

export interface OwnedModule {
	courseId: string;
}

/** The module's course if this teacher owns it; null otherwise (answer 404). */
export async function teacherOwnedModule(
	db: D1Database,
	teacherId: string,
	moduleId: string,
): Promise<OwnedModule | null> {
	const row = await db
		.prepare(
			`SELECT m.course_id FROM modules m JOIN courses c ON c.id = m.course_id
			 WHERE m.id = ? AND c.owner_id = ?`,
		)
		.bind(moduleId, teacherId)
		.first<{ course_id: string }>();
	return row ? { courseId: row.course_id } : null;
}

export interface OwnedItem {
	courseId: string;
	moduleId: string;
	kind: "material" | "test";
}

/** The item's place in the outline if this teacher owns its course; null otherwise (answer 404). */
export async function teacherOwnedItem(
	db: D1Database,
	teacherId: string,
	itemId: string,
): Promise<OwnedItem | null> {
	const row = await db
		.prepare(
			`SELECT i.module_id, i.kind, m.course_id FROM items i
			 JOIN modules m ON m.id = i.module_id
			 JOIN courses c ON c.id = m.course_id
			 WHERE i.id = ? AND c.owner_id = ?`,
		)
		.bind(itemId, teacherId)
		.first<{ module_id: string; kind: OwnedItem["kind"]; course_id: string }>();
	return row ? { courseId: row.course_id, moduleId: row.module_id, kind: row.kind } : null;
}

/**
 * A student may read an item iff it is published and its course is assigned to their group.
 * Returns the course id, or null (answer 404).
 */
export async function studentReadableItem(
	db: D1Database,
	studentId: string,
	itemId: string,
): Promise<{ courseId: string; kind: OwnedItem["kind"] } | null> {
	const row = await db
		.prepare(
			`SELECT m.course_id, i.kind FROM items i
			 JOIN modules m ON m.id = i.module_id
			 JOIN group_courses gc ON gc.course_id = m.course_id
			 JOIN group_students gs ON gs.group_id = gc.group_id
			 WHERE i.id = ? AND i.published = 1 AND gs.student_id = ?`,
		)
		.bind(itemId, studentId)
		.first<{ course_id: string; kind: OwnedItem["kind"] }>();
	return row ? { courseId: row.course_id, kind: row.kind } : null;
}

/**
 * Who may download a file attached to a material: a student who may read that material, or a
 * teacher who may view its course. Admins have no reading UI, so they get 404 like strangers.
 */
export async function userCanDownloadFile(
	db: D1Database,
	user: { id: string; role: "student" | "teacher" | "admin" },
	itemId: string,
	courseId: string,
): Promise<boolean> {
	if (user.role === "student") return (await studentReadableItem(db, user.id, itemId)) !== null;
	if (user.role === "teacher") return teacherCanViewCourse(db, user.id, courseId);
	return false;
}

/** The question's course if this teacher owns it; null otherwise (answer 404). */
export async function teacherOwnedQuestion(
	db: D1Database,
	teacherId: string,
	questionId: string,
): Promise<{ courseId: string } | null> {
	const row = await db
		.prepare(
			`SELECT q.course_id FROM questions q JOIN courses c ON c.id = q.course_id
			 WHERE q.id = ? AND c.owner_id = ?`,
		)
		.bind(questionId, teacherId)
		.first<{ course_id: string }>();
	return row ? { courseId: row.course_id } : null;
}
