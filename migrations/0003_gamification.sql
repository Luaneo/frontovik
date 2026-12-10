-- Awards are separate from academic test grades. Keys make replay/concurrent reads safe.
CREATE TABLE point_ledger (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 course_id TEXT NOT NULL REFERENCES courses(id),
 reason TEXT NOT NULL,
 points INTEGER NOT NULL CHECK(points > 0),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX point_ledger_user_idx ON point_ledger(user_id);
CREATE TABLE achievements (
 user_id TEXT NOT NULL REFERENCES users(id),
 achievement_id TEXT NOT NULL,
 course_id TEXT NOT NULL REFERENCES courses(id),
 earned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(user_id,achievement_id)
);
