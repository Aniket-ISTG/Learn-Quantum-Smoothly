#!/usr/bin/env bash
# Runs every migration in supabase/migrations in timestamp order inside a throwaway postgres
# container with no network, with its RLS tests, then every rollback in reverse order, then
# the whole cycle once more. Never touches a Supabase project.
#
# For each migration <ts>_<name>.sql the files are:
#   supabase/rollback/<ts>_<name>.down.sql
#   supabase/tests/rls.test.sql            when <name> is learning_core
#   supabase/tests/rls_<name>.test.sql     otherwise
# A test file runs in phase main right after its migration and in phase after
# (-v phase=after) right after its rollback. Each rollback is also compared with a schema
# dump taken just before its migration, so "leaves nothing behind" is checked on the catalog
# (tables, policies, grants, functions, triggers), not only by the test file.
#
# Usage (from anywhere): bash supabase/tests/run.sh
# Env: PG_IMAGE (default postgres:17)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
image="${PG_IMAGE:-postgres:17}"
name="lqs-rls-test-$$"
tests_dir="$root/supabase/tests"
work="$(mktemp -d)"

shopt -s nullglob
migrations=("$root"/supabase/migrations/*.sql)   # glob output is sorted, timestamps sort lexically
shopt -u nullglob
[ "${#migrations[@]}" -gt 0 ] || { echo "no migration found" >&2; exit 1; }

mig_base() { basename "$1" .sql; }
mig_name() { mig_base "$1" | sed -E 's/^[0-9]+_//'; }
rollback_of() { echo "$root/supabase/rollback/$(mig_base "$1").down.sql"; }
tests_of() {
  if [ "$(mig_name "$1")" = "learning_core" ]; then echo "$tests_dir/rls.test.sql"
  else echo "$tests_dir/rls_$(mig_name "$1").test.sql"; fi
}

for f in "$tests_dir/stub_auth.sql" "$tests_dir/stub_realtime.sql"; do
  [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
done
for m in "${migrations[@]}"; do
  for f in "$m" "$(rollback_of "$m")" "$(tests_of "$m")"; do
    [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
  done
done

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

# --network none: loopback only. The image is pulled by `docker run` before the container starts.
docker run -d --name "$name" --network none \
  -e POSTGRES_PASSWORD=test -e POSTGRES_HOST_AUTH_METHOD=trust \
  --tmpfs /var/lib/postgresql/data:rw,size=512m \
  "$image" -c fsync=off -c synchronous_commit=off >/dev/null

# During first-boot init the server listens on the unix socket only, so a TCP
# probe succeeds only once the real server is up.
ready=0
for _ in $(seq 1 60); do
  if docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres; then ready=1; break; fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "postgres did not become ready" >&2; docker logs "$name" | tail -20 >&2; exit 1; }

psql_file() { # psql_file <file> [extra psql args...]
  local file="$1"; shift
  docker exec -i "$name" psql -X -q -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 "$@" -f - < "$file"
}

# Schema-only dump without the test helper schema (the tests create and extend it).
snapshot() { # snapshot <outfile>
  # pg_dump 17.6+ writes a random \restrict token on two lines; drop them before comparing.
  docker exec "$name" pg_dump -U postgres -h 127.0.0.1 -s --exclude-schema=t postgres \
    | grep -Ev '^\\(un)?restrict ' > "$1"
}

step() { echo "== $*"; }

apply_all() { # apply_all <label>
  local m
  for m in "${migrations[@]}"; do
    snapshot "$work/before.$(mig_base "$m").$1"
    step "$1: migration $(mig_base "$m")"
    psql_file "$m"
    if [ "$1" = first ]; then
      step "$1: tests $(basename "$(tests_of "$m")")"
      psql_file "$(tests_of "$m")"
    fi
  done
}

rollback_all() { # rollback_all <label>
  local i m
  for ((i = ${#migrations[@]} - 1; i >= 0; i--)); do
    m="${migrations[$i]}"
    step "$1: rollback $(mig_base "$m")"
    psql_file "$(rollback_of "$m")"
    step "$1: after-rollback tests $(basename "$(tests_of "$m")")"
    psql_file "$(tests_of "$m")" -v phase=after
    snapshot "$work/after.$(mig_base "$m").$1"
    if ! diff -u "$work/before.$(mig_base "$m").$1" "$work/after.$(mig_base "$m").$1" > "$work/diff.txt"; then
      echo "FAIL: rollback of $(mig_base "$m") did not restore the schema it started from:" >&2
      head -40 "$work/diff.txt" >&2
      exit 1
    fi
  done
}

step "stub auth schema"
psql_file "$tests_dir/stub_auth.sql"
step "stub realtime schema"
psql_file "$tests_dir/stub_realtime.sql"

apply_all first
rollback_all first

# Rollbacks must leave the database able to take every migration again.
apply_all again
rollback_all again

echo "OK: ${#migrations[@]} migrations, rls tests, rollbacks (twice, schema restored)"
