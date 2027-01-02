ALTER TABLE tasks ADD COLUMN estimated_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN is_focus INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN project_id TEXT;
CREATE INDEX ix_tasks_board ON tasks(user_id,deleted_at,status,created_at);
CREATE INDEX ix_tasks_project ON tasks(user_id,project_id);
