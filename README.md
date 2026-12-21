# qMentor: Learn Quantum Smoothly

qMentor is a quantum computing learning platform, built for SIH (PS4). Learners study lessons, build circuits in a visual lab, write Qiskit, PennyLane or Cirq code, take graded challenges and quizzes, and get help from an AI tutor. Instructors run classes and see class analytics.

## Features

**Learn**
- Structured lessons in 7 modules: foundations, superposition, entanglement, query algorithms, search, Fourier, variational
- Quizzes per module, a spaced-review queue and practice sets
- Skill map and concept pages
- AI study plan built from your progress
- Daily streaks and a learning companion

**Build and run**
- Visual circuit builder with a statevector simulator, Bloch and probability views
- OpenQASM import and export, and code export to Qiskit, PennyLane and Cirq
- Code lab (Monaco editor) that runs Python in a sandbox; opens `.ipynb` files
- Optional qBraid backends next to the local simulators, with a daily job cap
- AI code generation and AI debugging help

**Challenges and grading**
- Graded circuit challenges, including variational challenges
- Submissions are checked on the backend

**Collaborate and teach**
- Classes with join codes, posts, member management and analytics (CSV export)
- Live collaboration rooms for a shared circuit (Supabase Realtime)
- Share links with comments

## Architecture

```text
Browser
  │
  ▼
Next.js frontend (port 3000) ──────────► Supabase
  │                                       ├── Auth (login, sessions)
  │                                       ├── Postgres + RLS (progress, classes, rooms)
  │                                       └── Realtime (collaboration rooms)
  ▼                                        ▲
Node backend (port 4000) ──────────────────┘ (service key, server only)
  ├── REST API (/api/...)
  ├── Circuit simulator, grading, content
  ├── AI features (Groq API)
  │
  ▼  X-Executor-Token
Python executor (port 10000, FastAPI)
  ├── Sandboxed Python runs (bubblewrap when available)
  ├── Qiskit + Aer, PennyLane, Cirq
  └── qBraid (optional)
```

## Tech stack

| Part | Stack |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Monaco, KaTeX, `@supabase/ssr` |
| Node backend | Node.js (no framework, native `http`), `@supabase/supabase-js`, Groq API |
| Executor | Python 3.11, FastAPI, Uvicorn, Qiskit 2 + Aer, PennyLane, Cirq, bubblewrap, Docker |
| Database and auth | Supabase (Postgres with row-level security, Auth, Realtime) |

## Prerequisites

- Node.js 20+ (22+ recommended)
- npm
- Python 3.11 (or Docker) for the executor
- A Supabase project ([supabase.com](https://supabase.com)) and, optionally, the Supabase CLI
- A Groq API key ([console.groq.com](https://console.groq.com))
- Optional: a qBraid API key, for qBraid backends

## Setup

### 1. Clone

```bash
git clone https://github.com/Aniket-ISTG/Learn-Quantum-Smoothly.git
cd Learn-Quantum-Smoothly
```

### 2. Supabase database

Apply the migrations in `supabase/migrations/` to your Supabase project, **in timestamp order**:

1. `20261210120000_learning_core.sql`: profiles, lesson progress, quiz attempts, challenge submissions, classes
2. `20261211120000_learning_v2.sql`: learner settings, review queue, practice sets, study plans, qBraid usage
3. `20261211130000_collaboration.sql`: shares and comments, class posts, collaboration rooms

With the Supabase CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Or paste each file into the Supabase SQL editor, in that order. Each migration has an undo script in `supabase/rollback/`.

In Supabase **Authentication → URL configuration**, add `http://localhost:3000/auth/callback` (and your production URL) to the redirect URLs.

### 3. Environment variables

All variables are listed in **[ENVIRONMENT.md](ENVIRONMENT.md)**. In short:

| Where | File | Main variables |
|---|---|---|
| Frontend | `frontend/.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_AI_BACKEND_URL` |
| Node backend | `backend/node-backend/.env.local` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, `EXECUTION_SERVICE_URL`, `EXECUTOR_TOKEN`, `FRONTEND_ORIGIN` |
| Executor | service environment | `EXECUTOR_TOKEN` (required), `QBRAID_API_KEY` (optional) |

Both apps have a `.env.example` to copy from. Generate the executor token with `openssl rand -hex 32` and set the **same** value on the backend and the executor.

> [!WARNING]
> Never commit `.env.local` files. `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, `EXECUTOR_TOKEN` and `QBRAID_API_KEY` are secrets: keep them on the backend or executor, never in the frontend.

### 4. Install dependencies

```bash
cd backend/node-backend && npm install
cd ../../frontend && npm install
```

### 5. Executor

**Option A: Docker (recommended)**

```bash
cd backend/executor
docker build -t quantum-executor .
# with qBraid support:  docker build --build-arg WITH_QBRAID=1 -t quantum-executor .
docker run -d -p 10000:10000 -e EXECUTOR_TOKEN=<token> --name quantum-executor quantum-executor
curl http://localhost:10000/health
```

**Option B: local Python**

```bash
cd backend/executor
python3.11 -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt                         # add requirements-qbraid.txt for qBraid
EXECUTOR_TOKEN=<token> uvicorn executor:app --host 0.0.0.0 --port 10000
```

Without bubblewrap (for example on macOS or Windows), code runs without the extra sandbox. Use Docker when you need isolation.

## Running

Open one terminal per service:

| Service | Command | URL | Health check |
|---|---|---|---|
| Executor | see step 5 | `http://localhost:10000` | `GET /health` → `{"status":"ok","version":...}` |
| Node backend | `cd backend/node-backend && npm run dev` | `http://localhost:4000` | `GET /health` → `{"status":"ok","executionServiceConfigured":true}` |
| Frontend | `cd frontend && npm run dev` | `http://localhost:3000` | open in a browser, sign up |

Without the Supabase variables, the backend has no data store and the frontend sends every protected page (`/learn`, `/lab`, `/code`, `/dashboard`, ...) to `/login`.

## Tests

| Part | Command |
|---|---|
| Node backend | `cd backend/node-backend && LQS_SKIP_ENV_FILE=1 npm test` |
| Executor | `cd backend/executor && pip install -r requirements-dev.txt && python -m pytest -q tests` (or `docker build --target test .`) |
| Database RLS | `bash supabase/tests/run.sh` (needs Docker; uses a throwaway Postgres, never your Supabase project) |
| Frontend | `cd frontend && npm run lint && npm run build`; unit tests: `node --test "components/**/test/*.test.mjs" "lib/**/test/*.test.mjs"` |

## Deployment

1. **Database:** apply the migrations to the production Supabase project (step 2). Add the production `/auth/callback` URL in Supabase Auth.
2. **Executor:** deploy the Docker image (for example on Render). Set `EXECUTOR_TOKEN`, and `QBRAID_API_KEY` if used.
3. **Node backend:** deploy `backend/node-backend` (`npm start`). Set the backend variables, `FRONTEND_ORIGIN` to the frontend URL, and `TRUST_PROXY=1` behind a proxy such as Render.
4. **Frontend:** deploy `frontend` (for example on Vercel). Set the three `NEXT_PUBLIC_` variables. `NEXT_PUBLIC_AI_BACKEND_URL` points to the deployed backend.

The `supabase/` folder itself is not deployed. Only the migrations' effect on the database matters.

## Project structure

```text
Learn-Quantum-Smoothly/
├── ENVIRONMENT.md                 # Every environment variable, with defaults
├── supabase/
│   ├── migrations/                # Database schema, RLS and Realtime (apply in order)
│   ├── rollback/                  # Undo script per migration
│   └── tests/                     # RLS tests, run.sh
├── backend/
│   ├── fixtures/                  # Shared circuit fixtures
│   ├── executor/                  # Python execution service (FastAPI)
│   │   ├── executor.py            # App: /health, /v1/backends, /v1/run-qasm, /v1/run-code
│   │   ├── sandbox.py             # Sandboxed Python runs (bubblewrap, limits)
│   │   ├── harness.py             # Wraps learner code
│   │   ├── backends.py            # Local simulators
│   │   ├── qbraid_adapter.py      # Optional qBraid backends
│   │   ├── contract.py, schemas.py
│   │   ├── tests/
│   │   └── Dockerfile             # base → test → runtime stages
│   └── node-backend/              # Node API server
│       ├── server.js              # HTTP server (port 4000)
│       ├── routes/                # ai, challenges, circuit-io, classes, codegen, companion,
│       │                          # learning, progress, quizzes, rooms, run, social, study-plan
│       ├── circuit/               # Gates, statevector simulator, QASM and code export
│       ├── grading/               # Challenge, quiz and variational grading
│       ├── content/               # Challenges, quizzes, concepts
│       ├── ai/                    # Groq prompts: tutor, analysis, codegen, debug, study plan
│       ├── lib/                   # Auth, router, Supabase client, stores, executor client,
│       │   └── stores/            # metrics, streaks, review scheduling
│       ├── scripts/               # metrics.js
│       └── test/
└── frontend/                      # Next.js app
    ├── app/
    │   ├── (app)/                 # learn, lab, lab/rooms, code, challenges, practice, plan,
    │   │                          # skills, dashboard, classes, instructor, s/[token] (shares)
    │   ├── login/, signup/, auth/callback/
    │   └── layout.tsx, page.tsx   # Landing page
    ├── components/                # circuit-builder, code, learn, lab, collab, classes,
    │                              # instructor, dashboard, plan, skills, tutor, ui, ...
    ├── content/lessons/           # Lesson content per module
    ├── lib/                       # api, supabase, auth, circuit-builder, collab, notebook, ...
    └── proxy.ts                   # Auth check and redirects for protected routes
```

## License

Developed as an educational quantum computing platform for Smart India Hackathon (SIH).
