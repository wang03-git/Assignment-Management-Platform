"""Prepare a one-time import into an empty D1 database from a private SQLite backup."""

import base64
import hmac
import json
import sqlite3
import sys
from pathlib import Path


def export(backup, secrets, output):
    pepper = json.loads(secrets.read_text())["PASSWORD_PEPPER"].encode()
    source = sqlite3.connect(backup.as_uri() + "?mode=ro", uri=True)
    db = sqlite3.connect(":memory:")
    source.backup(db)
    db.execute("DELETE FROM sessions")
    for key, encoded in db.execute("SELECT id,password_hash FROM users").fetchall():
        prefix, salt, digest = encoded.rsplit("$", 2)
        if prefix != "$argon2id$v=19$m=65536,t=3,p=4":
            raise ValueError("Unexpected Argon2 parameters")
        raw = base64.b64decode(digest + "=")
        if len(raw) != 32 or len(base64.b64decode(salt + "==")) != 16:
            raise ValueError("Unexpected digest length")
        verifier = hmac.digest(pepper, raw, "sha256").hex()
        db.execute(
            "UPDATE users SET password_hash=? WHERE id=?", (salt + "$" + verifier, key)
        )
    with output.open("x", encoding="utf-8") as f:
        for stmt in db.iterdump():
            if stmt not in ("BEGIN TRANSACTION;", "COMMIT;"):
                print(stmt, file=f)


if __name__ == "__main__":
    export(*(Path(arg).resolve() for arg in sys.argv[1:]))
