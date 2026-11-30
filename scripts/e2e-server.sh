#!/usr/bin/env bash
# Production-like E2E server: the BUILT worker (dist/server) running in workerd
# via `wrangler dev`, with an isolated, freshly migrated + seeded local D1.
# Local only; never touches remote resources.
set -euo pipefail
PORT="${E2E_PORT:-4322}"
STATE=".wrangler/e2e-state"
rm -rf "$STATE"
npx wrangler d1 migrations apply DB --local --persist-to "$STATE" >/dev/null
node scripts/seed-local.mjs --persist-to="$STATE" >/dev/null
[ -f dist/server/wrangler.json ] || npx astro build
exec npx wrangler dev -c dist/server/wrangler.json --local --port "$PORT" --persist-to "$STATE" \
  --var APP_ENV:test \
  --var "APP_BASE_URL:http://localhost:${PORT}" \
  --var "BETTER_AUTH_URL:http://localhost:${PORT}" \
  --var BETTER_AUTH_SECRET:local-test-secret-not-for-production-use-0000 \
  --var FEATURE_FLAGS:first_party_analytics
