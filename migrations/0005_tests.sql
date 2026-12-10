-- 0005 (Lane A): the course question bank, tests built from it, and students' attempts.

-- A course's question bank. One question can be used in several tests of the same course.
-- `data` is type-specific JSON (src/shared/questions.ts) and includes the correct answer, so it is
-- never sent to students before grading.
CREATE TABLE questions (
	id          TEXT PRIMARY KEY,
	course_id   TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
	type        TEXT NOT NULL,
	prompt      TEXT NOT NULL,
	data        TEXT NOT NULL,
	explanation TEXT NOT NULL DEFAULT '',
	created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX questions_course_idx ON questions (course_id, created_at);

-- Settings of a test item.
CREATE TABLE tests (
	item_id      TEXT PRIMARY KEY REFERENCES items (id) ON DELETE CASCADE,
	pass_percent INTEGER NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 1 AND 100),
	updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Which bank questions a test uses, in which order, for how many points. A question that is in
-- a test can't be deleted (no cascade): the teacher removes it from the tests first.
CREATE TABLE test_questions (
	item_id     TEXT NOT NULL REFERENCES tests (item_id) ON DELETE CASCADE,
	question_id TEXT NOT NULL REFERENCES questions (id),
	position    INTEGER NOT NULL,
	points      INTEGER NOT NULL CHECK (points > 0),
	PRIMARY KEY (item_id, question_id)
);
CREATE INDEX test_questions_question_idx ON test_questions (question_id);

-- One student's attempt at a test. `snapshot` freezes the questions (with answers and points) and
-- the pass mark when the attempt starts, so later edits by the teacher don't change it.
-- Grading fills answers/score/passed/results and submitted_at, exactly once.
CREATE TABLE attempts (
	id             TEXT PRIMARY KEY,
	item_id        TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
	student_id     TEXT NOT NULL REFERENCES users (id),
	attempt_number INTEGER NOT NULL,
	snapshot       TEXT NOT NULL,
	max_score      REAL NOT NULL,
	answers        TEXT,
	results        TEXT,
	score          REAL,
	passed         INTEGER CHECK (passed IN (0, 1)),
	started_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	submitted_at   TEXT,
	UNIQUE (item_id, student_id, attempt_number)
);
-- At most one unfinished attempt per student and test.
CREATE UNIQUE INDEX attempts_open_idx ON attempts (item_id, student_id) WHERE submitted_at IS NULL;
CREATE INDEX attempts_student_idx ON attempts (student_id, item_id);
