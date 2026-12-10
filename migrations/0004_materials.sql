-- 0004 (Lane A): theory material bodies and the files teachers attach to them.

-- One row per material item. The body is Markdown; raw HTML in it is never rendered.
CREATE TABLE materials (
	item_id    TEXT PRIMARY KEY REFERENCES items (id) ON DELETE CASCADE,
	body       TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Access record for an uploaded file. The bytes live in the FILES KV namespace under key = id,
-- and are served only by GET /api/files/:id after an access check (see src/worker/access.ts).
CREATE TABLE material_files (
	id           TEXT PRIMARY KEY,
	item_id      TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
	name         TEXT NOT NULL,
	content_type TEXT NOT NULL,
	size         INTEGER NOT NULL,
	created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX material_files_item_idx ON material_files (item_id, created_at);
