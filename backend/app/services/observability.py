"""Low-cardinality Prometheus metrics and secret-safe structured logging."""

import json
import logging
import sys
import time
from datetime import UTC, datetime, timedelta

from prometheus_client import (
    CONTENT_TYPE_LATEST,
    REGISTRY,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)
from sqlalchemy import func, select

from app.models import AIJob, AIWorkerHeartbeat, SimulationRun

HTTP_REQUESTS = Counter(
    "buyora_http_requests_total",
    "HTTP requests served by the API.",
    ("method", "route", "status"),
)
HTTP_REQUEST_DURATION = Histogram(
    "buyora_http_request_duration_seconds",
    "HTTP request duration in seconds.",
    ("method", "route"),
)
AI_CALLS = Counter(
    "buyora_ai_calls_total",
    "AI calls by workflow and outcome.",
    ("workflow", "outcome"),
)
AI_CALL_DURATION = Histogram(
    "buyora_ai_call_duration_seconds",
    "AI call latency in seconds.",
    ("workflow",),
)
AI_TOKENS = Counter(
    "buyora_ai_tokens_total",
    "Provider-reported AI tokens.",
    ("workflow", "direction"),
)
AI_COST_USD = Counter(
    "buyora_ai_reported_cost_usd_total",
    "Provider-reported AI cost in USD; unreported cost is not estimated.",
    ("workflow",),
)
AI_COST_OBSERVATIONS = Counter(
    "buyora_ai_cost_observations_total",
    "AI calls for which a provider reported cost.",
    ("workflow",),
)
OPTIONAL_AI_FAILURES = Counter(
    "buyora_optional_ai_failures_total",
    "Failed optional AI jobs by bounded operation kind.",
    ("kind",),
)
WORKER_LOOP_FAILURES = Counter(
    "buyora_worker_loop_failures_total",
    "Worker queue-loop failures by bounded queue name.",
    ("queue",),
)
STALE_COMPETITOR_WARNINGS = Counter(
    "buyora_stale_competitor_evidence_warnings_total",
    "Market analyses containing stale or future-dated competitor evidence.",
)
PDF_EXPORTS = Counter(
    "buyora_pdf_exports_total", "Report PDF exports by outcome.", ("outcome",)
)
QUEUE_JOBS = Gauge(
    "buyora_queue_jobs",
    "Durable queue records by queue and status.",
    ("queue", "status"),
)
OPTIONAL_WORKERS = Gauge(
    "buyora_optional_ai_workers",
    "Fresh optional-AI worker heartbeats by capability.",
    ("capability",),
)

_WORKFLOWS = {"simulation", "image_analysis", "market_analysis", "platform_generation"}
_OUTCOMES = {"success", "fallback", "failed"}
_QUEUE_STATUSES = {
    "queued",
    "running",
    "completed",
    "failed",
    "report_ready",
    "report_ready_partial",
    "interrupted",
}
_CAPABILITIES = {"image_analysis", "market_analysis", "platform_generation"}
_QUEUES = {"simulation", "optional_ai"}


class JsonLogFormatter(logging.Formatter):
    """Emit JSON logs without request bodies, query strings or exception details."""

    def format(self, record: logging.LogRecord) -> str:
        event = getattr(record, "event_fields", {})
        payload = {
            "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": record.getMessage(),
        }
        if isinstance(event, dict):
            payload.update(event)
        return json.dumps(payload, ensure_ascii=False, default=str)


def configure_logging() -> None:
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    if not root.handlers:
        root.addHandler(logging.StreamHandler(sys.stdout))
    for handler in root.handlers:
        handler.setFormatter(JsonLogFormatter())
    # The API middleware emits the same request facts with a route template,
    # avoiding raw URLs and unstructured duplicate access logs.
    logging.getLogger("uvicorn.access").disabled = True


def record_ai_call(
    workflow: str,
    outcome: str,
    *,
    latency_ms: int | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    cost_usd: float | None = None,
) -> None:
    if workflow not in _WORKFLOWS:
        workflow = "simulation"
    if outcome not in _OUTCOMES:
        outcome = "failed"
    AI_CALLS.labels(workflow, outcome).inc()
    if isinstance(latency_ms, int) and latency_ms >= 0:
        AI_CALL_DURATION.labels(workflow).observe(latency_ms / 1000)
    if isinstance(input_tokens, int) and input_tokens >= 0:
        AI_TOKENS.labels(workflow, "input").inc(input_tokens)
    if isinstance(output_tokens, int) and output_tokens >= 0:
        AI_TOKENS.labels(workflow, "output").inc(output_tokens)
    if isinstance(cost_usd, (int, float)) and cost_usd >= 0:
        AI_COST_USD.labels(workflow).inc(float(cost_usd))
        AI_COST_OBSERVATIONS.labels(workflow).inc()
    if (
        workflow in {"image_analysis", "market_analysis", "platform_generation"}
        and outcome == "failed"
    ):
        OPTIONAL_AI_FAILURES.labels(workflow).inc()


def record_stale_competitor_warning(count: int) -> None:
    if count > 0:
        STALE_COMPETITOR_WARNINGS.inc(count)


def record_worker_loop_failure(queue: str) -> None:
    WORKER_LOOP_FAILURES.labels(queue if queue in _QUEUES else "simulation").inc()


def record_pdf_export(outcome: str) -> None:
    PDF_EXPORTS.labels(outcome if outcome in {"success", "failed"} else "failed").inc()


def metrics_response():
    """Return Prometheus exposition bytes and content type for the API route."""
    from fastapi.responses import Response

    return Response(generate_latest(REGISTRY), media_type=CONTENT_TYPE_LATEST)


def instrument_http(application) -> None:
    logger = logging.getLogger("buyora.http")

    @application.middleware("http")
    async def observe_request(request, call_next):
        started = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            return response
        finally:
            route = getattr(request.scope.get("route"), "path", "unmatched")
            method = (
                request.method
                if request.method
                in {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}
                else "OTHER"
            )
            duration = time.perf_counter() - started
            HTTP_REQUESTS.labels(method, route, str(status)).inc()
            HTTP_REQUEST_DURATION.labels(method, route).observe(duration)
            logger.info(
                "http_request",
                extra={
                    "event_fields": {
                        "event": "http_request",
                        "method": method,
                        "route": route,
                        "status": status,
                        "duration_ms": round(duration * 1000, 2),
                    }
                },
            )


def refresh_queue_metrics(session_factory) -> None:
    """Refresh durable queue gauges; labels never include seller or job IDs."""
    for queue in ("simulation", "optional_ai"):
        for state in _QUEUE_STATUSES:
            QUEUE_JOBS.labels(queue, state).set(0)

    with session_factory() as db:
        simulation_counts = db.execute(
            select(SimulationRun.status, func.count()).group_by(SimulationRun.status)
        ).all()
        optional_counts = db.execute(
            select(AIJob.status, func.count()).group_by(AIJob.status)
        ).all()
        heartbeats = db.scalars(
            select(AIWorkerHeartbeat).where(
                AIWorkerHeartbeat.updated_at > datetime.now(UTC) - timedelta(seconds=30)
            )
        ).all()

    for state, count in simulation_counts:
        if state in _QUEUE_STATUSES:
            QUEUE_JOBS.labels("simulation", state).set(count)
    for state, count in optional_counts:
        if state in _QUEUE_STATUSES:
            QUEUE_JOBS.labels("optional_ai", state).set(count)
    for capability in _CAPABILITIES:
        OPTIONAL_WORKERS.labels(capability).set(
            sum(capability in (row.capabilities or []) for row in heartbeats)
        )
