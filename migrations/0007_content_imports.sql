-- 0007: content packages (content/<name>/course.json) imported by scripts/db-setup.ts.
-- One row per imported package. The import writes it last, and every import statement is skipped
-- once it exists: after the first import the database is the course's source of truth, so later
-- deploys never bring back what a teacher edited or deleted.
CREATE TABLE content_imports (
	package_id  TEXT PRIMARY KEY,
	-- No foreign key: the course may be deleted later, and the row must stay so it doesn't return.
	course_id   TEXT NOT NULL,
	imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- The real course (content/intro-programming) takes the title «Введение в программирование»; the
-- seeded demo course gets its own. Fresh databases get the new title from the seed instead.
UPDATE courses
SET title = 'Демокурс: как устроен компьютер',
	description = 'Небольшой демонстрационный курс: два модуля для знакомства с платформой.'
WHERE id = 'crs_intro' AND title = 'Введение в программирование';
