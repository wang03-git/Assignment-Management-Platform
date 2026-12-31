#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
(cd backend && uv sync --frozen)
cp backend/domain.py cloud/domain.py
if [ ! -s cloud/almanac.py ] || [ backend/build_calendar.py -nt cloud/almanac.py ] || [ backend/records.py -nt cloud/almanac.py ] || [ backend/uv.lock -nt cloud/almanac.py ]; then
  backend/.venv/bin/python backend/build_calendar.py
fi
(cd frontend && npm ci --no-audit --no-fund && VITE_CLOUD=true npm run build)
pywrangler deploy "$@"
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ]; then exit 0; fi
done
(cd services && npm ci --no-audit --no-fund && wrangler deploy)
(cd pages && wrangler pages deploy --branch main)
