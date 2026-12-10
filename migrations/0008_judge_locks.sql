-- Programming questions (#13): one trial run of a program per user at a time. A row is the
-- running request's lock; it expires on its own, so a request that died frees it.
CREATE TABLE judge_locks (
	user_id    TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL
);
