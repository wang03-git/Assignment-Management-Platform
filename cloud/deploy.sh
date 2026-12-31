#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

if [ "${1:-}" != "--publish" ]; then
  (cd backend && uv sync --frozen)
  cp backend/domain.py cloud/domain.py
  if [ ! -s cloud/almanac.py ] || [ backend/build_calendar.py -nt cloud/almanac.py ] || [ backend/records.py -nt cloud/almanac.py ] || [ backend/uv.lock -nt cloud/almanac.py ]; then
    backend/.venv/bin/python backend/build_calendar.py
  fi
  (cd frontend && npm ci --no-audit --no-fund && VITE_CLOUD=true npm run build)
  (cd services && npm ci --no-audit --no-fund)
  if [ "${1:-}" = "--prepare" ]; then exit 0; fi
else
  shift
  # A newer release may already have finished testing while this job was queued.
  git fetch --quiet origin main
  if ! git diff --quiet HEAD FETCH_HEAD -- backend cloud frontend services pages wrangler.jsonc pyproject.toml pylock.toml .github/workflows; then
    echo "Superseded by a newer main build. Skipping publication."
    exit 0
  fi
  test "$(node -p "require('./frontend/dist/version.json').commit")" = "$(git rev-parse HEAD)"
fi

pywrangler deploy "$@"
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ]; then exit 0; fi
done
(cd services && wrangler deploy)
(cd pages && wrangler pages deploy --branch main)
site=https://assignment-management-platform.pages.dev
for attempt in $(seq 1 24); do
  if curl -fsS --max-time 8 "$site/version.json" | cmp -s frontend/dist/version.json - &&
     curl -fsS --max-time 8 "$site/" | cmp -s frontend/dist/index.html - &&
     curl -fsS --max-time 8 "$site/api/v1/health" | grep -Eq '"status":[[:space:]]*"ok"'; then
    echo "Verified $site"
    exit 0
  fi
  sleep 5
done
echo "Production verification failed" >&2
exit 1
