#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
export DATABASE_URL="sqlite:///$tmp/test.db" ALLOW_REGISTRATION=true INVITE_CODE=""
export TEST_URL=http://127.0.0.1:5174 API_TARGET=http://127.0.0.1:8012 OLD_BUILD="$tmp/old"
unset TEST_EMAIL TEST_INVITE MOBILE_WEBKIT AUDIT_THEMES
cleanup() {
  for pid in ${api_pid:-} ${web_pid:-}; do kill "$pid" 2>/dev/null || true; done
  wait || true
  python3 -c 'import shutil,sys; shutil.rmtree(sys.argv[1])' "$tmp"
}
trap cleanup EXIT
(
  cd backend
  uv sync --frozen
  .venv/bin/ruff check . ../cloud/entry.py
  .venv/bin/mypy --ignore-missing-imports ./*.py
  .venv/bin/alembic upgrade head
  .venv/bin/alembic check
  .venv/bin/pytest -q
)
npm ci --prefix services --no-audit --no-fund
node --test services/web.test.js sync/worker.test.js
(cd backend && exec .venv/bin/uvicorn main:app --port 8012 --log-level warning) &
api_pid=$!
cd frontend
npm ci --no-audit --no-fund
npm run lint
GITHUB_SHA=0000000000000000000000000000000000000000 VITE_CLOUD=true ./node_modules/.bin/vite build --outDir "$OLD_BUILD" --emptyOutDir
VITE_CLOUD=true npm run build
./node_modules/.bin/vite --port 5174 --strictPort --host 127.0.0.1 &
web_pid=$!
curl --retry 10 --retry-connrefused --retry-delay 1 -fsS "$TEST_URL/api/v1/health"
AUDIT_THEMES=1 npm test -- categories.spec.ts modules.spec.ts workbench.spec.ts updates.spec.ts --workers=2
