#!/usr/bin/env bash
# Runs the migrations and rule checks in a throwaway local Postgres. Needs Postgres 15 or newer installed.
set -euo pipefail
cd "$(dirname "$0")/.."
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$bin" ] && PATH="$bin:$PATH"
dir=$(mktemp -d); as=(); if [ "$(id -u)" = 0 ]; then chown postgres "$dir"; as=(runuser -u postgres --); fi
trap '"${as[@]}" "$(command -v pg_ctl)" -D "$dir/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
"${as[@]}" "$(command -v initdb)" -D "$dir/db" -A trust -E UTF8 --locale=C -U postgres >/dev/null
"${as[@]}" "$(command -v pg_ctl)" -D "$dir/db" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
db() { psql -h "$dir" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
db -f tests/stub.sql
for f in migrations/*.sql; do db -f "$f"; done
db -At -f tests/rules.sql 2>&1 | sed -E 's/^psql:[^ ]+ NOTICE: +//' | grep -v '^$'
node ../tests/filters.mjs "$dir"
