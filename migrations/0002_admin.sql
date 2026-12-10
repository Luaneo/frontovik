-- Keep the final active administrator, including under concurrent requests.
CREATE TRIGGER users_keep_last_admin BEFORE UPDATE OF role, is_active ON users
WHEN OLD.role = 'admin' AND OLD.is_active = 1
 AND (NEW.role <> 'admin' OR NEW.is_active = 0)
 AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND is_active = 1 AND id <> OLD.id)
BEGIN SELECT RAISE(ABORT, 'last_admin'); END;
CREATE TABLE student_imports (
 id TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL REFERENCES users(id),
 group_id TEXT NOT NULL REFERENCES groups(id),
 rows_json TEXT NOT NULL,
 confirmed INTEGER NOT NULL DEFAULT 0,
 passwords_csv TEXT,
 expires_at TEXT NOT NULL
);
