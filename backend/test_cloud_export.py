import base64
import hmac
import json
import sqlite3

from pwdlib import PasswordHash

from export_d1 import export


def test_preserve_account_without_exporting_sessions_or_reusable_proof(tmp_path):
    backup = tmp_path / "test.sqlite"
    db = sqlite3.connect(backup)
    db.executescript("""
        CREATE TABLE users(id text,password_hash text);
        CREATE TABLE sessions(id text);
        INSERT INTO sessions VALUES ('local-session');
    """)
    password_hash = PasswordHash.recommended().hash("dummy-password")
    db.execute("INSERT INTO users VALUES (?,?)", ("account", password_hash))
    db.commit()
    key = tmp_path / "test.json"
    key.write_text(json.dumps({"PASSWORD_PEPPER": "test-only"}))
    output = tmp_path / "test.sql"
    export(backup, key, output)
    sql = output.read_text()
    assert "local-session" not in sql
    assert password_hash not in sql
    cloud = sqlite3.connect(":memory:")
    cloud.executescript(sql)
    stored = cloud.execute(
        "SELECT password_hash FROM users WHERE id='account'"
    ).fetchone()[0]
    _, salt, digest = password_hash.rsplit("$", 2)
    assert (
        stored
        == salt
        + "$"
        + hmac.digest(b"test-only", base64.b64decode(digest + "="), "sha256").hex()
    )
    assert db.execute("SELECT count(*) FROM sessions").fetchone()[0] == 1
