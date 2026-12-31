#!/bin/sh
# Run once per day on a trusted host with Wrangler D1 export access.
set -eu
umask 077
cd "$(dirname "$0")/.."
dir="${AMP_BACKUPS:-$HOME/.local/share/assignment-management-platform/backups}"
mkdir -p "$dir"
tmp=$(mktemp -d "$dir/export-XXXXXXXX")
trap 'rm -f "$tmp/db.sql" "$tmp/log"; rmdir "$tmp"' EXIT
if ! wrangler d1 export assignment-management-platform --remote --output "$tmp/db.sql" >"$tmp/log" 2>&1; then
  echo "D1 export failed. Check Wrangler authentication." >&2
  exit 1
fi
python3 - "$tmp/db.sql" <<'PY'
import sqlite3, sys
from pathlib import Path
db = sqlite3.connect(":memory:")
db.executescript(Path(sys.argv[1]).read_text())
assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
for name in ('users','tasks','kb','finance','ai_history'):
    db.execute(f"SELECT 1 FROM {name} LIMIT 1")
PY
mv "$tmp/db.sql" "$dir/amp-$(date -u +%Y-%m-%dT%H%M%SZ).sql"
echo "D1 backup verified"
