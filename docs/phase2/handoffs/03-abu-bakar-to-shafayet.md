# Stage 3 — Abu Bakar to Shafayet

Prepared: 2026-12-14. Contract version: **1.0**. Target migration: **0018** (no schema changes required beyond Stage 2).
Status: AB1–AB4 technical implementation and automated verification complete on branch `feature/ab1-ab2-analytics-pdf`; PR merge to `main`, provisioned live staging host/URL, and Shafayet acceptance remain pending. No teammate approval is implied.

## 1. What changed

### AB1 — Advanced analytics & comparative reporting
- `backend/app/services/report_queries.py`:
  - `advanced_analytics(run)` computes deterministic, AI-simulated-labeled analytics strictly from immutable saved `run.report` and `run.inputs` snapshots (never invokes live AI providers):
    - Seven-dimension distributions (`count`, `mean`, `median`, `min`, `max`) excluding failed evaluations.
    - Role/category `segments` and multi-persona `budget_segments` (High / Medium / Low / Unspecified budget sensitivity).
    - `trust_signals` (normalized dict) and `trust_breakdown` (Trust distribution, `supplied_cues`, `visible_cues`, `missing_cues`, `negative_cues`, `visibility_rate`).
    - `purchase_intent` and `purchase_intent_breakdown` (High >= 76, Moderate 60–75, Low < 60 tiers + `top_blockers`).
    - `objection_groups`, `information_gaps`, `recommendations`, and normalized `optional_analyses` (`image_insights`, `market_comparisons` with provenance/dates).
  - `compare_reports(runs)` compares two completed reports with explicit `simulation_label`, `score_definition`, `rules_versions`, `completed_counts`, `prompt_versions`, `persona_count_difference`, `overall_score_difference`, and `comparison_notes` when persona counts or versions differ.
- `backend/app/schemas/execution.py` & `backend/app/api/routes/execution.py`:
  - `GET /reports/{report_id}/analytics?offset=0&limit=50` (authenticated, seller-owned, paginated reactions).
  - `POST /reports/compare` (authenticated, seller-owned, completed-only).

### AB2 — Downloadable PDF reports
- `backend/app/services/report_pdf.py` & `backend/app/api/routes/execution.py`:
  - `GET /reports/{report_id}/pdf` returns `application/pdf` with `Content-Disposition: attachment; filename="buyora-report-{report_id}.pdf"` from saved report data only.
  - Includes simulation disclaimers, product/post details, seven-dimension score table, purchase-intent tiers, budget & persona segments, trust signals, recurring information gaps, objections, recommendations, optional image/market findings with provenance **only when present**, and methodology/model/prompt/date footer.
  - Escapes all dynamic text for ReportLab XML safety and registers a Bangla-capable TrueType font when installed (`fonts-lohit-beng-bengali` bundled in `backend/Dockerfile`, or `BUYORA_PDF_FONT_PATH` / system fallback).

### AB3 — Docker, CI/CD & staging/release pipelines
- Containers & Compose: `backend/Dockerfile`, `frontend/Dockerfile`, `compose.yaml`, `compose.staging.yaml`, `.env.compose.example`, `.dockerignore`, `backend/.dockerignore`, `frontend/.dockerignore`.
- CI: `.github/workflows/ci.yml` runs backend Ruff lint/format + pytest (including disposable PostgreSQL 17 migration/integration tests without live Tokens.bd tokens) + Docker build, and frontend unit/integration tests + lint + TypeScript check + production build + Docker build.
- Staging & production release:
  - `.github/workflows/staging.yml` builds and pushes lowercase `ghcr.io/<owner>/<repo>` SHA-tagged backend and frontend images on `main` pushes and deploys to `environment: staging` when `STAGING_DEPLOY_ENABLED=true`.
  - `.github/workflows/release.yml` provides an approval-gated `workflow_dispatch` workflow (`environment: production`) that promotes an already-verified SHA image tag after confirming staging verification, running `migrate` before restarting services.

### AB4 — Monitoring, reliability & operational documentation
- `backend/app/services/observability.py`, `backend/app/main.py`, `backend/worker.py`, `backend/app/api/routes/health.py`, `backend/app/services/simulation_worker.py`, `backend/app/services/persona_jobs.py`, `backend/app/services/ai/jobs.py`:
  - Health endpoints: `GET /api/v1/health/live`, `GET /api/v1/health/ready`, and `GET /api/v1/health/status` (aggregate queue counts for `simulation`, `persona_adaptation`, `optional_ai` + fresh optional-AI worker capabilities; no seller/job IDs or DB connection strings).
  - Structured JSON stdout logging (`JsonLogFormatter`) omitting request bodies, query strings, secrets, and raw tracebacks.
  - Opt-in Prometheus metrics (`METRICS_ENABLED=true`) on API `/metrics` (refreshes durable queue gauges on scrape) and worker `:9101`, tracking HTTP requests/latency, durable queue depth (including `partially_failed`), worker loop failures, AI calls/latency/tokens/provider-reported cost across all workflows, image-analysis & optional-AI failures, stale competitor evidence warnings, and PDF export success/failure outcomes.
- Monitoring stack & runbook: `ops/prometheus/prometheus.yml`, `ops/prometheus/alerts.yml`, `ops/grafana/dashboards/buyora-overview.json`, `ops/grafana/provisioning/`, `backend/docs/operations-ab4.md`, and `backend/scripts/check_stage3_smoke.py`.

## 2. How to run it

### Local full stack via Docker Compose
1. Copy `.env.compose.example` to `.env.compose` and replace local placeholder passwords (`POSTGRES_PASSWORD`, `GRAFANA_ADMIN_PASSWORD`).
2. Start core stack (`db`, `migrate`, `api`, `worker`, `frontend`):
   ```powershell
   docker compose --env-file .env.compose up --build
   ```
3. Start with Prometheus (`127.0.0.1:9090`) and Grafana (`127.0.0.1:3002`):
   ```powershell
   docker compose --env-file .env.compose --profile monitoring up --build
   ```

### Local direct backend + worker
From `backend/`:
```powershell
uv sync --locked
uv run alembic upgrade head
uv run uvicorn main:app --reload
# In a separate terminal when SIMULATION_WORKER_ENABLED=false:
uv run python worker.py
```

### Required environment variable names (never commit values)
- Database & storage: `DATABASE_URL`, optional `MIGRATION_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET`
- Auth & CORS: `CORS_ORIGINS`, `SESSION_COOKIE_NAME`, `SESSION_COOKIE_SECURE`, `SESSION_COOKIE_SAMESITE`, `SESSION_LIFETIME_SECONDS`
- AI providers (backend-only): `TOKEN_BD_API_URL`, `TOKEN_BD_API_KEY`, `TOKEN_BD_MODEL`, `TOKEN_BD_VISION_MODEL`, `LLM_FALLBACK_ENABLED`, `PHASE2_AI_ENABLED`, `MARKET_EVIDENCE_MAX_AGE_DAYS`, `PHASE2_AI_*`
- Operations & monitoring: `SIMULATION_WORKER_ENABLED`, `METRICS_ENABLED`, `WORKER_METRICS_HOST`, `WORKER_METRICS_PORT`, `BUYORA_PDF_FONT_PATH` (optional), `GRAFANA_ADMIN_USER`, `GRAFANA_ADMIN_PASSWORD`
- Frontend build arg: `NEXT_PUBLIC_API_URL`
- Staging/Production GitHub Environment vars/secrets: `STAGING_DEPLOY_ENABLED`, `STAGING_HOST`, `STAGING_USER`, `STAGING_PATH`, `STAGING_API_URL`, `STAGING_MONITORING_ENABLED`, `STAGING_SSH_KEY`, `STAGING_GHCR_TOKEN`, `GRAFANA_ADMIN_PASSWORD` (and `PRODUCTION_*` equivalents for `release.yml`).

## 3. Contract and sample responses for Stage 4 UI

- OpenAPI specification: [`../openapi.json`](../openapi.json)
- Generated frontend TypeScript types: `frontend/src/lib/api-schema.ts` (regenerated via `uv run python scripts/export_frontend_contract.py`)
- Committed example-only fixtures & JSON Schemas:
  - [`../fixtures/report_analytics.json`](../fixtures/report_analytics.json) / [`../schemas/report_analytics.schema.json`](../schemas/report_analytics.schema.json)
  - [`../fixtures/report_comparison.json`](../fixtures/report_comparison.json) / [`../schemas/report_comparison.schema.json`](../schemas/report_comparison.schema.json)
  - [`../fixtures/health_status.json`](../fixtures/health_status.json) / [`../schemas/health_status.schema.json`](../schemas/health_status.schema.json)
  - Plus Stage 1/2 fixtures (`image_created`, `image_reference`, `image_analysis_response`, `competitor_evidence`, `market_response`, `platform_response`, `advanced_report`, `stage2_outputs`).

### Authentication & CORS rules
- Sign in via `POST /auth/login` with `credentials: "include"`.
- Session uses the HttpOnly `buyora_session` cookie.
- All mutating browser requests (`POST`, `PUT`, `PATCH`, `DELETE`) must send a trusted `Origin` listed in `CORS_ORIGINS`; otherwise the API returns `403 {"detail":"Origin is not trusted"}`.
- `Retry-After` is exposed in CORS `Access-Control-Expose-Headers` for `429` handling.

### Endpoint summary & error matrix by Stage 4 screen

| Screen | Endpoints | Success status | Key error responses (`{"detail": "..."}` or 422 array) |
| --- | --- | --- | --- |
| **Auth / Session** | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | `200`, `204` | `401` invalid/expired session, `403` untrusted Origin |
| **SF1 Image Analysis** | `POST/PUT/DELETE /products/{id}/images...`, `POST/GET /products/{id}/images/{img}/analyses...` | `201`, `200`, `204`, `202` | `401` unauth, `404` unowned/missing, `409` replace conflict, `413` >5 MB, `422` unsupported image type, `429` + `Retry-After` rate/budget limit, `503` vision/storage worker unavailable |
| **SF2 Competitor & Market** | `POST/GET/PATCH/DELETE /competitor-evidence...`, `POST/GET /products/{id}/market-analyses...` | `201`, `200`, `202`, `204` | `401`, `404`, `422` missing currency/price pair or invalid URL/date, `429` + `Retry-After`, `503` market worker unavailable |
| **SF2 Platform Variants** | `POST/GET /posts/{id}/variants...`, `POST/GET /posts/{id}/variants/{vid}/revisions` | `201`, `200` | `401`, `404`, `422` invalid platform/language, `429` + `Retry-After`, `503` AI worker unavailable (manual seller-authored variants still succeed!) |
| **SF3 Advanced Analytics** | `GET /reports`, `GET /reports/{id}`, `GET /reports/{id}/analytics?offset=0&limit=50`, `POST /reports/compare` | `200` | `401` unauth, `404` report not owned/not terminal, `409` comparing incomplete report (`{"detail":"Only fully completed reports can be compared"}`), `422` duplicate report IDs or invalid date/pagination bounds |
| **SF3 PDF Export** | `GET /reports/{id}/pdf` | `200` (`application/pdf`, `Content-Disposition: attachment; filename="buyora-report-{id}.pdf"`) | `401` unauth, `404` unowned/missing report, `500` `{"detail":"Report PDF could not be generated"}` |
| **Ops / Health** | `GET /api/v1/health/live`, `GET /api/v1/health/ready`, `GET /api/v1/health/status` | `200` | `503` `{"detail":"Database unavailable"}` |

### Sample error responses
```json
// 401 Unauthorized
{"detail": "Not authenticated"}

// 403 Untrusted Origin (CSRF check on mutation)
{"detail": "Origin is not trusted"}

// 404 Owned resource missing or belongs to another seller
{"detail": "Report not found"}

// 409 Comparing an incomplete report
{"detail": "Only fully completed reports can be compared"}

// 429 Optional AI allowance exhausted (includes Retry-After header in seconds)
{"detail": "AI request rate limit reached"}

// 503 Durable optional AI processor unavailable
{"detail": "Image analysis processing is unavailable"}
```

## 4. How to test it

All routine tests use mocked/fake AI adapters and never consume Tokens.bd credits.

### Backend (from `backend/`)
```powershell
uv sync --locked
uv run ruff check .
uv run ruff format --check .
uv run pytest -q
# Focused AB1-AB4 analytics, PDF, contract, and reliability suite:
uv run pytest -q tests/test_report_analytics_pdf.py tests/test_observability.py tests/test_phase2_contract.py tests/test_api.py tests/test_execution.py
```

### Disposable PostgreSQL migration & concurrency verification (from `backend/`)
```powershell
docker run --detach --name buyora-stage3-pg --env POSTGRES_PASSWORD=local-test-only --publish 127.0.0.1:55439:5432 postgres:17
$env:BUYORA_TEST_POSTGRES_URL = "postgresql://postgres:local-test-only@127.0.0.1:55439/postgres?sslmode=disable"
uv run pytest -q tests/test_postgres_migrations.py
docker stop buyora-stage3-pg; docker rm buyora-stage3-pg
```

### Frontend baseline compatibility (from `frontend/`)
```powershell
npm test
npm run test:integration
npm run lint
npx tsc --noEmit
npm run build
```

### Local/staging smoke check (from `backend/`)
```powershell
$env:BUYORA_SMOKE_API_URL = "http://127.0.0.1:8000"
uv run python scripts/check_stage3_smoke.py
# Optional authenticated report + analytics + PDF check (env vars only):
# $env:BUYORA_SMOKE_EMAIL = "<staging-test-email>"
# $env:BUYORA_SMOKE_PASSWORD = "<staging-test-password>"
```

### Verified test evidence (2026-12-14)
- Full backend suite: **306 passed** (SQLite/unit/API/contract/observability) + **4 passed** (`tests/test_postgres_migrations.py` against a live disposable `postgres:17` Docker container) = **310 passed total**.
- Backend Ruff lint and format checks: **All checks passed** across **140 Python files**.
- Frontend unit tests (`npm test`): **37 passed**.
- Frontend live isolated FastAPI integration test (`npm run test:integration`): **1 passed**.
- Frontend `eslint`, `npx tsc --noEmit`, and `next build` (production build): **passed**.
- `docker compose -f compose.yaml config -q`: **passed**; frontend image and backend `fonts-lohit-beng-bengali` + `uv sync` image layers built cleanly.
- Live single-project Vercel deployment (`https://buyora.vercel.app`): `/` (200), `/backend/api/v1/health/live` (200), `/backend/api/v1/health/ready` (200, Supabase connected), `/backend/api/v1/health/status` (200), and `/backend/openapi.json` (200).
- Contract verification (`test_phase2_contract.py`): OpenAPI (`docs/phase2/openapi.json`) and all 14 JSON fixtures/schemas (including `report_analytics`, `report_comparison`, and `health_status`) match current Pydantic models and FastAPI routes.

## 5. Known limitations & operational notes

1. **Staging host provisioning:** The repository includes complete Dockerfiles, Compose files, GitHub Actions CI/staging/production workflows, and smoke-check tooling, but does not contain a provisioned cloud host, DNS/TLS domain, or live credentials. Once the team supplies the staging host and GitHub Environment secrets, run `staging.yml` and verify with `scripts/check_stage3_smoke.py`.
2. **Backup/restore drill:** Exact `pg_dump` / `pg_restore` and rollback commands are documented in [`../../../backend/docs/operations-ab4.md`](../../../backend/docs/operations-ab4.md). Execute and log a live restore drill against a disposable target once the staging database host is connected. Remember Supabase Storage objects require a separate bucket backup plan.
3. **Private `/metrics` protection:** Keep `METRICS_ENABLED=false` outside private networks, and ensure any public staging reverse proxy blocks external access to `/metrics`. Prometheus (`9090`) and Grafana (`3002`) bind only to `127.0.0.1`.
4. **Bangla PDF rendering:** `backend/Dockerfile` installs `fonts-lohit-beng-bengali` so containerized PDF exports embed Bangla glyphs. On minimal developer machines without a Bangla TTF font, ReportLab falls back to `Helvetica` and appends a clear font-availability note in the PDF footer. Complex Indic conjunct shaping in ReportLab is basic compared to browser print-to-PDF.

## 6. Shafayet's starting point & UI integration checklist (Stage 4)

Consume the generated types from `frontend/src/lib/api-schema.ts` and sample fixtures in `docs/phase2/fixtures/`. Do not rename or invent backend endpoints.

- [ ] **Auth & error handling:** Send `credentials: "include"` on every API call; handle `401` (session expired -> redirect/re-login), `403` (origin mismatch), `429` (read `Retry-After` header), and `503` (graceful unavailable banner while keeping core simulation usable).
- [ ] **SF1 Image upload & insights:** Use `POST/PUT/DELETE /products/{id}/images...` and `POST/GET /products/{id}/images/{img}/analyses...`. Display `observation` separately from `feedback`/`suggestions`; preserve `metadata.source` (`ai`, `unavailable`, or legacy `null`); never imply authenticity or conversion guarantees.
- [ ] **SF2 Competitor & market insights:** Use `/competitor-evidence` and `/products/{id}/market-analyses`. Always show `observed_at` and `source_url`/`source_note` (display `"Source unknown"` when both are null). Handle `data_status === "insufficient_data"` without fabricating comparison charts.
- [ ] **SF2 Multi-platform variants:** Use `/posts/{id}/variants` and `/variants/{id}/revisions` for `facebook`, `instagram`, `tiktok`, `whatsapp`. Preserve `origin` badges (`ai`, `fallback`, `seller`). Keep original post immutable.
- [ ] **SF3 Advanced analytics:** Consume `GET /reports/{id}/analytics` (`dimension_distributions`, `segments`, `budget_segments`, `trust_signals`, `trust_breakdown`, `purchase_intent_breakdown`, `objection_groups`, `information_gaps`, `recommendations`, `optional_analyses`, paginated `reactions`). Display `simulation_label` and `score_definition` prominently.
- [ ] **SF3 Report comparison:** Consume `POST /reports/compare`. Surface `rules_versions`, `completed_counts`, `persona_count_difference`, and any `comparison_notes` warnings when comparing different sizes or scoring versions.
- [ ] **SF3 PDF export:** Link/fetch `GET /reports/{id}/pdf` with credentials (`blob()` download using the `Content-Disposition` filename); surface clean error states on `404`/`500` without breaking the report view.
- [ ] **Staging URL & test account handover:** Obtain the live staging API URL, configured `CORS_ORIGINS`, and staging test account credentials from the team's secure channel once the staging host is provisioned.

## Remaining team acceptance

- [ ] Merge Abu Bakar's Stage 3 PR(s) into `main` with green CI checks.
- [ ] Provision staging host, configure GitHub Environment secrets/vars, run `staging.yml`, and share live staging URL + test account securely with Shafayet.
- [ ] Execute and record a live backup/restore drill on the staging database.
- [ ] Shafayet verifies fixtures/endpoints and accepts the Stage 3 handover.
