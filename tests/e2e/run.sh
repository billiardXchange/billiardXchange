#!/usr/bin/env bash
# Builds the site against a throwaway local database and walks through it in a browser.
# Needs Postgres, Playwright, and PostgREST (set POSTGREST to its path).
set -euo pipefail
cd "$(dirname "$0")/../.."
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$bin" ] && PATH="$bin:$PATH"
export PGDIR SECRET=local-test-secret-that-is-long-enough-123 REST=http://127.0.0.1:54998
PGDIR=$(mktemp -d); as=(); if [ "$(id -u)" = 0 ]; then chown postgres "$PGDIR"; chmod 755 "$PGDIR"; as=(runuser -u postgres --); fi
pids=(); trap 'kill "${pids[@]}" 2>/dev/null || true; "${as[@]}" "$(command -v pg_ctl)" -D "$PGDIR/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$PGDIR"' EXIT
"${as[@]}" "$(command -v initdb)" -D "$PGDIR/db" -A trust -E UTF8 --locale=C -U postgres >/dev/null
"${as[@]}" "$(command -v pg_ctl)" -D "$PGDIR/db" -o "-k $PGDIR -c listen_addresses=''" -l "$PGDIR/log" -w start >/dev/null
db() { psql -h "$PGDIR" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
db -f supabase/tests/stub.sql; for f in supabase/migrations/*.sql; do db -f "$f"; done
db -c "create role authenticator login noinherit; grant anon, authenticated to authenticator"
PGRST_DB_URI="postgres://authenticator@/postgres?host=$PGDIR" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$SECRET PGRST_SERVER_PORT=54998 PGRST_SERVER_HOST=127.0.0.1 "${POSTGREST:-postgrest}" >"$PGDIR/rest.log" 2>&1 & pids+=($!)
node tests/e2e/server.mjs & pids+=($!)
VITE_SUPABASE_URL=http://127.0.0.1:54999 VITE_SUPABASE_KEY=test npx vite build --outDir "$PGDIR/site" --logLevel error
node node_modules/vite/bin/vite.js preview --outDir "$PGDIR/site" --port 54997 --host 127.0.0.1 --logLevel error & pids+=($!)
for i in $(seq 40); do curl -sf "$REST/listings" >/dev/null && curl -sf http://127.0.0.1:54997/ >/dev/null && break; sleep .25; done
node tests/e2e/walk.cjs
