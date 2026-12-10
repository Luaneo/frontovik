-- 0001: users & sessions, groups, course outline, learning-activity event log.
-- Lane A adds content tables (material bodies, questions, tests, attempts) in later migrations;
-- Lane B adds gamification tables. Never edit an applied migration — add a new one.

CREATE TABLE users (
	id            TEXT PRIMARY KEY,
	login         TEXT NOT NULL UNIQUE COLLATE NOCASE,
	full_name     TEXT NOT NULL,
	role          TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
	password_hash TEXT NOT NULL,
	is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
	created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Session id is the SHA-256 hash of the cookie token, so a leaked DB doesn't leak live sessions.
CREATE TABLE sessions (
	id         TEXT PRIMARY KEY,
	user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE groups (
	id         TEXT PRIMARY KEY,
	name       TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- v1 rule: a student belongs to exactly one group (UNIQUE student_id).
CREATE TABLE group_students (
	group_id   TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
	student_id TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
	PRIMARY KEY (group_id, student_id)
);

-- A teacher can teach several groups.
CREATE TABLE group_teachers (
	group_id   TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
	teacher_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	PRIMARY KEY (group_id, teacher_id)
);
CREATE INDEX group_teachers_teacher_idx ON group_teachers (teacher_id);

-- owner_id = the teacher responsible for the course (may edit it).
CREATE TABLE courses (
	id          TEXT PRIMARY KEY,
	title       TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	owner_id    TEXT NOT NULL REFERENCES users (id),
	created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX courses_owner_idx ON courses (owner_id);

CREATE TABLE group_courses (
	group_id  TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
	course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
	PRIMARY KEY (group_id, course_id)
);
CREATE INDEX group_courses_course_idx ON group_courses (course_id);

CREATE TABLE modules (
	id         TEXT PRIMARY KEY,
	course_id  TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
	title      TEXT NOT NULL,
	position   INTEGER NOT NULL,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX modules_course_idx ON modules (course_id, position);

-- An outline item is either a theory material or a test. Content lives in kind-specific tables
-- added by Lane A, keyed by item id.
CREATE TABLE items (
	id         TEXT PRIMARY KEY,
	module_id  TEXT NOT NULL REFERENCES modules (id) ON DELETE CASCADE,
	kind       TEXT NOT NULL CHECK (kind IN ('material', 'test')),
	title      TEXT NOT NULL,
	position   INTEGER NOT NULL,
	published  INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX items_module_idx ON items (module_id, position);

-- Append-only learning-activity log: the contract between lanes. Write only via recordEvent().
CREATE TABLE events (
	id              TEXT PRIMARY KEY,
	type            TEXT NOT NULL,
	version         INTEGER NOT NULL,
	actor_id        TEXT NOT NULL REFERENCES users (id),
	course_id       TEXT REFERENCES courses (id),
	module_id       TEXT REFERENCES modules (id),
	item_id         TEXT REFERENCES items (id),
	payload         TEXT NOT NULL DEFAULT '{}',
	idempotency_key TEXT NOT NULL UNIQUE,
	created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX events_actor_idx ON events (actor_id, created_at);
CREATE INDEX events_course_idx ON events (course_id, created_at);
CREATE INDEX events_type_idx ON events (type, created_at);
