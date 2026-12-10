-- 0006 (Lane A, ticket #6): test settings and attempt time limits.

-- NULL means "no limit". The deadline is an ISO-8601 UTC timestamp.
ALTER TABLE tests ADD COLUMN deadline TEXT;
ALTER TABLE tests ADD COLUMN time_limit_minutes INTEGER CHECK (time_limit_minutes > 0);
ALTER TABLE tests ADD COLUMN max_attempts INTEGER CHECK (max_attempts > 0);
-- Whether students see correct answers and explanations after submitting. Off by default.
ALTER TABLE tests ADD COLUMN show_review INTEGER NOT NULL DEFAULT 0 CHECK (show_review IN (0, 1));

-- When the attempt must be submitted: the earlier of start + time limit and the deadline.
ALTER TABLE attempts ADD COLUMN ends_at TEXT;
-- 1 when the time ran out before the answers arrived: graded as empty, score 0.
ALTER TABLE attempts ADD COLUMN expired INTEGER NOT NULL DEFAULT 0 CHECK (expired IN (0, 1));
