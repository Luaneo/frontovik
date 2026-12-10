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

export async function teacherCanAccessGroup(
	db: D1Database,
	teacherId: string,
	groupId: string,
): Promise<boolean> {
	return (
		(await db
			.prepare("SELECT 1 AS ok FROM group_teachers WHERE group_id=? AND teacher_id=?")
			.bind(groupId, teacherId)
			.first()) !== null
	);
}
