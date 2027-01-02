-- Derived data only. The source of truth remains kb.
CREATE TABLE IF NOT EXISTS kb_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kb_id TEXT NOT NULL,
  pos INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  UNIQUE(user_id,kb_id,pos)
);
CREATE INDEX IF NOT EXISTS kb_recent ON kb_chunks(user_id,id DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS kb_search USING fts5(
  user_id, title, body, content='kb_chunks', content_rowid='id', tokenize='trigram'
);
CREATE TRIGGER IF NOT EXISTS kb_index_add AFTER INSERT ON kb_chunks BEGIN
  INSERT INTO kb_search(rowid,user_id,title,body) VALUES(new.id,new.user_id,new.title,new.body);
END;
CREATE TRIGGER IF NOT EXISTS kb_index_remove AFTER DELETE ON kb_chunks BEGIN
  INSERT INTO kb_search(kb_search,rowid,user_id,title,body) VALUES('delete',old.id,old.user_id,old.title,old.body);
END;
CREATE VIEW IF NOT EXISTS kb_passages AS
SELECT k.user_id,k.id AS kb_id,j.key*550+1 AS pos,k.title,substr(coalesce(k.description,''),j.key*550+1,650) AS body
FROM kb k, json_each('[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36]') j
WHERE k.deleted_at IS NULL AND (j.key=0 OR j.key*550+100<length(k.description));
CREATE TRIGGER IF NOT EXISTS kb_add AFTER INSERT ON kb BEGIN
  INSERT INTO kb_chunks(user_id,kb_id,pos,title,body) SELECT * FROM kb_passages WHERE kb_id=new.id;
END;
CREATE TRIGGER IF NOT EXISTS kb_change AFTER UPDATE OF description,title,deleted_at,user_id ON kb
WHEN old.description IS NOT new.description OR old.title IS NOT new.title OR old.deleted_at IS NOT new.deleted_at OR old.user_id IS NOT new.user_id BEGIN
  DELETE FROM kb_chunks WHERE user_id=old.user_id AND kb_id=old.id;
  INSERT INTO kb_chunks(user_id,kb_id,pos,title,body) SELECT * FROM kb_passages WHERE kb_id=new.id;
END;
CREATE TRIGGER IF NOT EXISTS kb_remove AFTER DELETE ON kb BEGIN
  DELETE FROM kb_chunks WHERE user_id=old.user_id AND kb_id=old.id;
END;
INSERT OR IGNORE INTO kb_chunks(user_id,kb_id,pos,title,body) SELECT * FROM kb_passages;
