# AB4 operations, reliability and handover

This runbook covers the local/staging observability stack, safe failure checks,
database recovery and the information needed for a staging handover. Operational
metrics contain bounded route/job labels only; request bodies, query strings,
seller IDs, job IDs, prompts and provider secrets are never metric labels.

## Health and telemetry

- `GET /api/v1/health/live` checks that the API process is responding.
- `GET /api/v1/health/ready` checks PostgreSQL with `SELECT 1`.
- `GET /api/v1/health/status` returns aggregate durable queue counts
  (`simulation`, `persona_adaptation`, `optional_ai`) and active optional-AI
  worker capabilities without exposing seller IDs, job IDs, or database details.
- `GET /metrics` is disabled by default for direct backend runs. Set
  `METRICS_ENABLED=true` to expose Prometheus metrics. Local Compose enables it
  and refreshes queue gauges on scrape so queue depth stays visible even if a
  standalone worker stops.
- The separate worker serves metrics on port `9101` inside the Compose network.
  Do not publish this port to the public host network.
- API metrics include request counts/duration by route template, status, and
  method. Worker metrics include durable simulation, persona-adaptation, and
  optional-AI queue counts, fresh AI-worker capabilities, AI calls/tokens/latency,
  provider-reported cost, failed worker loops, image-analysis and optional-AI
  failures, stale competitor evidence and PDF export outcomes.
- Cost is counted only when the provider reports it; missing prices are not
  estimated. The report API's saved usage remains the source for per-report
  usage details.
- Logs are JSON on stdout. They use route templates and fixed error categories,
  and omit request/response bodies, query parameters and exception contents.
- Production releases use `.github/workflows/release.yml` with GitHub
  Environment `production` approval rules to promote a verified SHA image
  without rebuilding untested code.
- Local and staging smoke checks can be run without spending Tokens.bd credits
  via `uv run python scripts/check_stage3_smoke.py` (set `BUYORA_SMOKE_API_URL`,
  and optionally `BUYORA_SMOKE_EMAIL` / `BUYORA_SMOKE_PASSWORD` in the shell
  environment for authenticated report/analytics/PDF verification).

The API's `/metrics` route must be private. In staging, scrape it from the
Compose network and configure the public reverse proxy to deny requests to
`/metrics`. Prometheus and Grafana publish only on host loopback (`127.0.0.1`);
access them through SSH forwarding or a separately protected internal route.

## Local dashboard and alerts

Copy `.env.compose.example` to `.env.compose` and set a non-default local
`GRAFANA_ADMIN_PASSWORD`. Start the stack from the repository root:

```powershell
docker compose --env-file .env.compose --profile monitoring up --build
```

- Grafana: <http://127.0.0.1:3002> (dashboard folder **Buyora**, dashboard
  **Buyora Staging Operations**)
- Prometheus: <http://127.0.0.1:9090>
- API metrics: <http://127.0.0.1:8000/metrics>

The dashboard shows request rate, queue depth, AI p95 latency/outcomes, AI
failures, stale evidence warnings and PDF failures. Prometheus rules alert when
the API/worker scrape disappears, queued work is not progressing, optional AI
or worker loops fail, PDF export fails, or stale competitor evidence is seen.
Configure the Prometheus alert receiver for the team's notification channel
before relying on alerts; the local stack has no external notification target.

Stop without deleting metrics history:

```powershell
docker compose --env-file .env.compose --profile monitoring down
```

Add `-v` only when intentionally deleting the local database and monitoring
volumes.

## Staging monitoring

The staging Compose file enables API and worker metrics. To run the bundled
Prometheus/Grafana services after the staging host and copied `ops/` files are
available:

1. Set GitHub Environment variable `STAGING_MONITORING_ENABLED=true`.
2. Set GitHub Environment secret `GRAFANA_ADMIN_PASSWORD` to a unique secret.
3. Ensure the staging reverse proxy blocks public `/metrics` requests.
4. Deploy through the staging workflow. It copies the Prometheus/Grafana
   provisioning files and starts those services only when the variable is true.
5. Reach the dashboards through SSH forwarding to host ports 9090 and 3002.

When monitoring is enabled, the deployment stops before starting the monitoring
profile if `GRAFANA_ADMIN_PASSWORD` is missing. Otherwise, leave the variable
unset/false; the API and worker remain deployed without the bundled dashboards.
No live URL, test account or database backup can be verified until the team
configures its staging host and credentials.

## Failure and recovery checks

The repository tests use fake AI providers and disposable database fixtures;
they do not spend Tokens.bd credits:

```powershell
cd backend
uv run pytest -q tests/test_ai_execution.py tests/test_execution.py tests/test_stage2_jobs.py tests/test_report_analytics_pdf.py tests/test_observability.py
```

The tests cover a failed persona followed by explicit retry, optional AI job
failure, report export and PDF rendering, plus metric/log output. To inspect the
live equivalent, check Grafana's **Worker queue depth**, **AI calls by outcome**,
and **Operational warnings and export failures** panels, then inspect API/worker
stdout for matching JSON events. Retry only after the cause is corrected. The
seller-owned `POST /simulation-runs/{id}/retry` and
`POST /simulation-runs/{id}/retry-failed` routes preserve completed evaluations;
do not reset queue tables by hand.

## Database backup, restore and migration safety

Use a protected shell on the staging host. Do not place database credentials in
the command line or commit a backup. `DATABASE_URL` should be loaded from the
host's secret environment. The destination must be a separate, empty disposable
database for a restore drill.

```sh
umask 077
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" --file "$BACKUP_FILE"
pg_restore --list "$BACKUP_FILE" >/dev/null
pg_restore --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"
```

After restore, run the backend migration/status checks and verify representative
users, products, reports and row counts against the source. Product images live
in Supabase Storage and need a separate bucket backup/restore plan; a PostgreSQL
dump does not contain those objects. Record the drill date, operator, restore
target and outcome without recording credentials.

Before a release, review Alembic revisions, back up the database, and run CI's
disposable-PostgreSQL migration checks. Staging applies migrations before
restarting the API/worker. Prefer a forward fix for an already-applied migration;
do not blindly run `alembic downgrade` against staging, because downgrades may
discard data. Keep the previous SHA-tagged image for application rollback:

```sh
IMAGE_TAG=<last-known-good-commit-sha> docker compose -f compose.staging.yaml up -d api worker frontend
```

Only restore a database backup as part of a planned recovery after assessing
data loss and migration compatibility. Test restore and rollback procedures on
an isolated target before using them during an incident.

## Secrets and handover checklist

- Keep `DATABASE_URL`, AI credentials, Supabase secret keys and
  `GRAFANA_ADMIN_PASSWORD` in GitHub Environment secrets or the host's protected
  `.env.staging`; never put them in Compose files or logs.
- Keep the host, staging path, API URL and monitoring enablement as GitHub
  Environment variables.
- Give Shafayet the staging API URL, auth instructions, CORS origins, OpenAPI
  document, sample report fixtures and a test account through the team's secure
  channel. Do not commit real test-account credentials.
- Verify API readiness, worker scrape status, a failed AI call, explicit worker
  retry and completed PDF export after staging is connected.
- Current blocker for live acceptance: the repository does not contain a
  provisioned staging host, database, DNS/TLS endpoint, credentials, or test
  account. Those must be supplied/configured by the workspace owner.
