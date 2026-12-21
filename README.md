# Buyora

Buyora is an AI-assisted pre-publish buyer-reaction simulator for Bangladeshi
social-commerce sellers. A seller can save a product and promotional post,
upload private product photos, record source-labeled competitor evidence,
select fictional buyer perspectives, run an AI-backed simulation, review
advanced analytics and platform-specific drafts, and export a downloadable PDF
report before publishing or boosting a post.

> Buyora produces fictional AI simulations. Reactions, scores, and the 60-viewer
> spread visualization are not real customer feedback, calibrated purchase
> probabilities, reach forecasts, or guarantees of sales.

---

## Project status (Phase 1 + Phase 2 Stages 1–4)

Phase 1 and **Phase 2 Stages 1–4** are implemented in the development checkout.
Shafayet's Stage 4 frontend is on `feat/phase2-frontend`. The handoff and
verification record cover the local implementation. GitHub CI, PR review and
merge, shared staging verification, and team release approval are pending.

[Stage 4 handoff](docs/phase2/handoffs/04-shafayet-to-release.md) ·
[Local verification](docs/phase2/verification/stage4-local-checks.json)

| Area | Implemented |
| --- | --- |
| Seller accounts & security | Argon2 passwords, HttpOnly `buyora_session` cookie, CSRF Origin validation, seller isolation (`404` on unowned records), and per-seller optional-AI rate/token budgets |
| Products & private images | Full product CRUD, private Supabase Storage upload/replace/delete, 5-minute signed URLs, and immutable image revision snapshots |
| Promotional posts & variants | Immutable post versions plus versioned multi-platform content variants (`facebook`, `instagram`, `tiktok`, `whatsapp`) with `seller` / `ai` / `fallback` origins |
| Personas & simulation modes | **30 curated buyer profiles** across Quick (5), Standard (10), Deep (20), and Extended (30) modes, English / Bangla / Banglish support, and contextual/AI persona adaptation |
| AI intelligence (Stage 2) | Seven-dimension buyer evaluations, Gemini 3.8 Flash vision image analysis with bounded input budgets, source-grounded competitor & market analysis with staleness exclusions, and grounded multi-platform copy drafts |
| Durable job execution | Separate simulation, persona-adaptation, and optional-AI PostgreSQL queues (`SKIP LOCKED`, leases, heartbeats, idempotent retries, and interruption recovery without rebilling) |
| Advanced analytics & PDF (Stage 3) | `GET /reports/{id}/analytics` (distributions, role & budget-sensitivity segments, trust/purchase-intent breakdowns, information gaps, immutable optional findings), `POST /reports/compare` with version/size notes, and `GET /reports/{id}/pdf` with Bangla TTF font support |
| Operations & observability (Stage 3) | `GET /api/v1/health/live`, `/ready`, `/status`, structured JSON stdout logs, Prometheus `/metrics` + worker `:9101` metrics, Grafana dashboard, 8 Prometheus alert rules, and smoke-check tooling |
| Deployment & CI/CD (Stage 3) | Dockerfiles, local/staging Compose (`--profile monitoring`), GitHub Actions CI (PostgreSQL 17 migrations + frontend/backend tests + Docker builds), GHCR staging deploy, approval-gated production release workflow, and single-project Vercel multi-service config (`vercel.json`) |
| Frontend workspace (Stage 4) | Product photo analysis/history, competitor evidence and market insights, four-platform content variants, optional report attachments, 5/10/20/30-persona presets, a live 3D progress view, advanced analytics, server comparisons, authenticated PDF download, and desktop/mobile browser tests |
| Landing page | Free, Starter, Growth, and Business pricing cards in BDT. The plans are presented for comparison without checkout or usage enforcement. |

---

## How Buyora works

```text
Seller account
    ↓
Product + private images (+ optional vision analysis) + competitor evidence (+ optional market analysis)
    ↓
Promotional post + immutable version (+ optional Facebook/Instagram/TikTok/WhatsApp variants)
    ↓
Audience + 30-persona catalog (Quick 5 / Standard 10 / Deep 20 / Extended 30)
    ↓
Durable PostgreSQL queues (simulation + persona adaptation + optional AI)
    ↓
Bounded worker → AI evaluator / deterministic fallback when required
    ↓
Immutable report snapshot → Advanced analytics → Report comparison → Server PDF export
```

The backend freezes the product, exact post version, audience, language,
personas, optional analysis snapshots, model identity, prompt/rules versions,
and execution policy when a run is created. Later edits never rewrite saved
reports.

---

## Technology stack

### Frontend
- Next.js 16 App Router, React 19, TypeScript
- CSS Modules and global CSS
- Typed FastAPI contract generated from OpenAPI (`frontend/src/lib/api-schema.ts`)

### Backend & Operations
- Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic (`0001`–`0018`)
- PostgreSQL + private object storage (Supabase or local Postgres in Docker)
- LiteLLM / Tokens.bd adapters, Gemini 3.8 Flash vision, LangGraph worker orchestration
- ReportLab PDF generator (`fonts-lohit-beng-bengali` bundled in Docker)
- Prometheus (`prometheus-client`), Grafana provisioned dashboards & alerts
- Docker Compose, GitHub Actions CI/CD, Vercel Services (`vercel.json`)

---

## Repository structure

```text
CSE-4113-Buyora/
├── .github/workflows/
│   ├── ci.yml                 # Backend Ruff/pytest/Postgres-17 + frontend tests/build + Docker/config checks
│   ├── staging.yml            # GHCR versioned image publish + opt-in staging Compose deploy
│   └── release.yml            # Approval-gated production image promotion workflow
├── backend/
│   ├── app/
│   │   ├── api/routes/        # Auth, products/images, posts/variants, competitor evidence, AI analyses, simulations, reports, health
│   │   ├── core/              # Settings, private storage client, persona diversity
│   │   ├── db/                # SQLAlchemy engine/session setup
│   │   ├── models/            # Persistent public + buyora schema models
│   │   ├── schemas/           # Execution, reporting, and Phase 2 v1.0 contracts
│   │   └── services/          # AI adapters/queues, worker, trust scoring, analytics, PDF, observability
│   ├── migrations/versions/   # Reviewed Alembic revisions 0001–0018
│   ├── scripts/               # Contract/fixture exporters, setup checks, Stage 3 smoke verification
│   ├── tests/                 # 311 backend tests (unit, API, contract, observability, Postgres 17 migrations)
│   ├── docs/                  # AI simulation, reports, and AB4 operations/recovery runbooks
│   ├── Dockerfile             # Python 3.13 + uv + fonts-lohit-beng-bengali
│   ├── main.py                # Standard ASGI entry point (uvicorn / Docker)
│   ├── vercel_app.py          # Vercel serverless ASGI entry point mounted at /backend
│   └── worker.py              # Standalone durable worker + Prometheus :9101 metrics server
├── frontend/
│   ├── src/app/               # Public and authenticated Next.js App Router pages
│   ├── src/components/        # Workspace, simulation, and report UI
│   ├── src/lib/               # Typed API client, generated OpenAPI types, state helpers
│   ├── tests/                 # Unit and live isolated FastAPI integration tests
│   └── Dockerfile             # Multi-stage Node 20 Next.js production container
├── ops/
│   ├── prometheus/            # prometheus.yml + 8 operational alert rules (alerts.yml)
│   └── grafana/               # Auto-provisioned datasource + Buyora Staging Operations dashboard
├── docs/
│   ├── Buyora_Phase_2_Sequential_Handover_README.md
│   └── phase2/                # OpenAPI, JSON schemas, example fixtures, and stage handoffs (01–03)
├── compose.yaml               # Local stack (db, migrate, api, worker, frontend + monitoring profile)
├── compose.staging.yaml       # Staging/production Compose deployment with optional monitoring profile
└── vercel.json                # Single-project Vercel Services config (frontend / + backend /backend)
```

---

## Local development

### Option 1 — Full stack with Docker Compose (recommended)

Includes PostgreSQL 17, automatic Alembic migrations, FastAPI API, standalone
worker, Next.js frontend, and optional Prometheus + Grafana monitoring:

```powershell
Copy-Item .env.compose.example .env.compose
# Update local passwords in .env.compose (git-ignored)

# Core app stack:
docker compose --env-file .env.compose up --build

# Full stack WITH Prometheus & Grafana monitoring:
docker compose --env-file .env.compose --profile monitoring up --build
```

- **Frontend:** http://localhost:3001
- **Backend Swagger UI:** http://localhost:8000/docs
- **Health & queue status:** http://localhost:8000/api/v1/health/status
- **Prometheus:** http://127.0.0.1:9090 (`buyora-api` and `buyora-worker` targets + 8 alert rules)
- **Grafana:** http://127.0.0.1:3002 (dashboard **Buyora → Buyora Staging Operations**)

Stop cleanly with `docker compose --env-file .env.compose --profile monitoring down`
(add `-v` only to wipe local volumes).

### Option 2 — Direct local backend + frontend

Prerequisites: Node.js 20.9+, Python 3.13+, `uv`, and a PostgreSQL/Supabase URL.

```powershell
# Terminal 1 — Backend (current schema head: 0018)
cd backend
uv sync --locked
Copy-Item .env.example .env
uv run alembic upgrade head
uv run uvicorn main:app --reload
# If SIMULATION_WORKER_ENABLED=false, also run: uv run python worker.py

# Terminal 2 — Frontend
cd frontend
npm ci --no-audit --no-fund
npm run dev
```

Frontend runs at http://localhost:3000 and API at http://127.0.0.1:8000.

---

## Deployment, CI/CD & monitoring

### GitHub Actions pipelines
- **[ci.yml](.github/workflows/ci.yml):** Runs on pull requests, pushes to `main`, and `workflow_dispatch`. Executes backend Ruff lint/format, full pytest suite including disposable PostgreSQL 17 migration & concurrency tests, Compose/Vercel/monitoring config validation, backend Docker build, frontend unit & live isolated API integration tests, ESLint, `tsc --noEmit`, Next.js build, and frontend Docker build. Uses mocked AI adapters (zero Tokens.bd spend).
- **[staging.yml](.github/workflows/staging.yml):** Builds and pushes lowercase `ghcr.io/<owner>/<repo>` SHA-tagged backend and frontend images on pushes to `main`, and deploys to `environment: staging` via `compose.staging.yaml` when `STAGING_DEPLOY_ENABLED=true` (with optional `--profile monitoring` when `STAGING_MONITORING_ENABLED=true`).
- **[release.yml](.github/workflows/release.yml):** Approval-gated manual release workflow (`environment: production`) that promotes a verified SHA image tag after confirming staging verification, running migrations before restarting services.

### Single-project Vercel deployment
Root [vercel.json](vercel.json) configures **Vercel Services** to host both
`frontend/` (Next.js at `/`) and `backend/` (FastAPI `vercel_app:app` at
`/backend/:path*`) on the same origin (avoiding cross-site cookie issues):
- Set `NEXT_PUBLIC_API_URL=/backend`, `CORS_ORIGINS=["https://<your-domain>"]`, `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_SAMESITE=lax`, `SIMULATION_WORKER_ENABLED=false`, plus Supabase and Tokens.bd secrets in Vercel Environment Variables.
- Because Vercel serverless functions do not run persistent `while True` loops, run `backend/worker.py` against the same Supabase `DATABASE_URL` (on a container host or locally during demos) to process queued simulation and optional-AI jobs.

### Smoke checks & operational runbook
Run a non-destructive smoke check against local or staging APIs (never spends Tokens.bd credits):

```powershell
cd backend
$env:BUYORA_SMOKE_API_URL = "http://127.0.0.1:8000"
uv run python scripts/check_stage3_smoke.py
```

See [AB4 operations, monitoring, backup/restore & rollback runbook](backend/docs/operations-ab4.md)
for full Prometheus/Grafana security guidance, `pg_dump` / `pg_restore` drills,
migration safety, and SHA image rollback steps.

---

## Verification

```powershell
# Backend (311 tests: 307 standard + 4 opt-in PostgreSQL 17 migration/concurrency tests)
cd backend
uv run ruff check .
uv run ruff format --check .
uv run pytest -q

# Frontend (44 unit + 1 isolated API integration + 20 desktop/mobile browser tests)
cd frontend
npm test
npm run test:integration
npm run lint
npx tsc --noEmit
npm run build
npx playwright install chromium
npm run test:e2e
```

---

## Team ownership (Phase 2 sequential handover)

| Stage | Member | GitHub | Phase 2 ownership |
| :---: | --- | --- | --- |
| **1** | **Sumaiya Rahman Soma** | [@srs4929](https://github.com/srs4929) | Schema extensions (`0012`–`0017`), private image/competitor/platform APIs, quotas, security & contracts |
| **2** | **H. M. Mehedi Hasan** | [@Mehedi26696](https://github.com/Mehedi26696) | 30-persona diversity, Gemini 3.8 Flash vision, grounded market insights, multi-platform AI & optional-AI queue (`0018`) |
| **3** | **Abu Bakar** | [@abs-Futy7](https://github.com/abs-Futy7) | Advanced analytics & comparison APIs, Bangla-capable PDF export, Docker/Compose, GitHub Actions CI/staging/release, Prometheus/Grafana monitoring, smoke tooling & Vercel config |
| **4** | **Chowdhury Shafahid Rahman** | [@Shafahid](https://github.com/Shafahid) | Final Phase 2 frontend screens (image, competitor/platform, analytics/PDF UI), accessibility & E2E verification |

---

## Documentation

- [Phase 2 sequential handover plan](docs/Buyora_Phase_2_Sequential_Handover_README.md)
- [Phase 2 API contract](docs/phase2/API_CONTRACT.md) · [Data model](docs/phase2/DATA_MODEL.md) · [AI outputs](docs/phase2/AI_OUTPUTS.md) · [OpenAPI spec](docs/phase2/openapi.json)
- Stage handoffs: [01 Shoma → Mehdi](docs/phase2/handoffs/01-shoma-to-mehdi.md) · [02 Mehdi → Abu Bakar](docs/phase2/handoffs/02-mehdi-to-abu-bakar.md) · [03 Abu Bakar → Shafayet](docs/phase2/handoffs/03-abu-bakar-to-shafayet.md) · [04 Shafayet → release](docs/phase2/handoffs/04-shafayet-to-release.md)
- [AB4 operations, monitoring & recovery runbook](backend/docs/operations-ab4.md)
- [Backend setup and APIs](backend/README.md) · [Frontend setup and integration](frontend/README.md)
- [AI implementation and scoring rubric](backend/docs/ai-simulation.md) · [Simulation jobs and reports](backend/docs/simulation-reports.md)
- [Product requirements](docs/PRODUCT_REQUIREMENTS_DOCUMENT.md) · [Phase 1 member tasks](docs/Buyora_Phase_1_Member_Tasks.md)
