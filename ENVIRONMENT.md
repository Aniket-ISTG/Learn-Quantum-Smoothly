# Environment variables

Names, purpose and defaults only. Never commit real values: the files below are git-ignored.
Secrets are marked **secret** and belong only in the backend or executor, never in the frontend.

## Frontend: `frontend/.env.local`

All three are public by design (`NEXT_PUBLIC_` values are built into the site). Rebuild or restart `next dev` after changing them.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL, `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key, `sb_publishable_...` (login, session refresh, Realtime rooms) |
| `NEXT_PUBLIC_AI_BACKEND_URL` | Node backend URL, `http://localhost:4000` locally |

## Node backend: `backend/node-backend/.env.local`

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Listen port (leave unset on Render) |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | Allowed browser origin for CORS |
| `SUPABASE_URL` | | Same as the frontend URL |
| `SUPABASE_PUBLISHABLE_KEY` | | Checks user logins (`SUPABASE_ANON_KEY` is the legacy name) |
| `SUPABASE_SECRET_KEY` | | **secret** · writes progress, grades, rooms (`SUPABASE_SERVICE_ROLE_KEY` is the legacy name) |
| `GROQ_API_KEY` | | **secret** · AI tutor, recommendations, study plan, code generation |
| `GROQ_MODEL` | backend default | Override the Groq model |
| `EXECUTION_SERVICE_URL` | | Executor URL, `http://localhost:10000` locally |
| `EXECUTOR_TOKEN` | | **secret** · must equal the executor's `EXECUTOR_TOKEN` |
| `QBRAID_DAILY_JOB_CAP` | `50` | Daily qBraid job cap, enforced by the backend |
| `TRUST_PROXY` | unset | `1` behind Render's proxy so rate limits see real client IPs |
| `TRUST_PROXY_HOPS` | `1` | Number of trusted proxies |
| `LQS_SKIP_ENV_FILE` | unset | `1` skips `.env.local` (tests only) |

## Executor: its service environment (Render, or `docker run -e`)

| Variable | Default | Purpose |
|---|---|---|
| `EXECUTOR_TOKEN` | | **secret** · required; the executor refuses every request without it |
| `EXECUTOR_ALLOW_CODE` | `1` | `0` is an off switch for running Python code |
| `EXEC_REQUIRE_ISOLATION` | `0` | `1` refuses to start without bubblewrap isolation (will not start on Render) |
| `EXEC_WALL_SECONDS` | `20` | Max run time |
| `EXEC_CPU_SECONDS` | `10` | CPU limit per run |
| `EXEC_MEM_MB` | `2048` | Memory limit per run |
| `EXEC_OUTPUT_BYTES` | `65536` | Output cap |
| `EXEC_NPROC` | `256` | Process limit (fork-bomb guard) |
| `EXEC_MAX_CONCURRENCY` | `2` | Runs at once |
| `QBRAID_API_KEY` | | **secret** · turns on qBraid free simulators |
| `QBRAID_DAILY_JOB_CAP` | `50` | Daily qBraid job cap in the executor |

Generate a token with `openssl rand -hex 32` and set the same value on the backend and the executor.
