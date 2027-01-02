ALTER TABLE kb ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0;
CREATE INDEX ix_kb_starred ON kb(user_id,deleted_at,is_starred,created_at);
