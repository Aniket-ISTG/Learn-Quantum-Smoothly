#!/usr/bin/env bash
# Runs the learning_core migration, its RLS tests and its rollback in a throwaway
# postgres container with no network. Never touches a Supabase project.
# Usage (from anywhere): bash supabase/tests/run.sh
# Env: PG_IMAGE (default postgres:17)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
image="${PG_IMAGE:-postgres:17}"
name="lqs-rls-test-$$"
migration="$root/supabase/migrations/20261210120000_learning_core.sql"
rollback="$root/supabase/rollback/20261210120000_learning_core.down.sql"
stub="$root/supabase/tests/stub_auth.sql"
tests="$root/supabase/tests/rls.test.sql"

for f in "$migration" "$rollback" "$stub" "$tests"; do
  [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
done

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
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

step() { echo "== $*"; }

step "stub auth schema"
psql_file "$stub"
step "migration"
psql_file "$migration"
step "rls tests"
psql_file "$tests"
step "rollback"
psql_file "$rollback"
step "after-rollback checks"
psql_file "$tests" -v phase=after
step "re-apply migration (rollback left nothing behind)"
psql_file "$migration"
psql_file "$rollback"
psql_file "$tests" -v phase=after

echo "OK: migration, rls tests, rollback"
