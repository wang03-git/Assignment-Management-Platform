CREATE TABLE IF NOT EXISTS kb_drafts(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_id TEXT NOT NULL,
  revision TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(user_id,record_id)
);
