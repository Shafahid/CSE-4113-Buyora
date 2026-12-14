import asyncio
import json
import logging
from datetime import date, timedelta
from uuid import uuid4

from prometheus_client import REGISTRY, generate_latest
from test_execution import ORIGIN, process, sign_in, start, verdict

from app.models import AIJob, AIRequestReservation, ProductImageAnalysis
from app.services.ai.jobs import configuration, execute, now, publish_heartbeat
from app.services.ai.provider import Gateway
from app.services.llm import ModelFailure
from app.services.observability import (
    JsonLogFormatter,
    record_ai_call,
    record_pdf_export,
    record_stale_competitor_warning,
    record_worker_loop_failure,
    refresh_queue_metrics,
)

pytest_plugins = ("test_execution",)


def _sample(name: str, labels: dict[str, str] | None = None) -> float:
    return REGISTRY.get_sample_value(name, labels or {}) or 0.0


def test_metrics_capture_ai_latency_usage_failures_and_operational_events():
    record_ai_call(
        "image_analysis",
        "failed",
        latency_ms=123,
        input_tokens=30,
        output_tokens=0,
    )
    record_ai_call(
        "simulation",
        "success",
        latency_ms=450,
        input_tokens=100,
        output_tokens=40,
        cost_usd=0.002,
    )
    record_stale_competitor_warning(2)
    record_pdf_export("failed")
    record_worker_loop_failure("simulation")

    metrics = generate_latest().decode()
    assert (
        'buyora_ai_calls_total{outcome="failed",workflow="image_analysis"}' in metrics
    )
    assert 'buyora_optional_ai_failures_total{kind="image_analysis"}' in metrics
    assert 'buyora_ai_tokens_total{direction="input",workflow="simulation"}' in metrics
    assert 'buyora_ai_reported_cost_usd_total{workflow="simulation"}' in metrics
    assert "buyora_stale_competitor_evidence_warnings_total" in metrics
    assert 'buyora_pdf_exports_total{outcome="failed"}' in metrics
    assert 'buyora_worker_loop_failures_total{queue="simulation"}' in metrics


def test_json_logs_emit_safe_event_fields_without_exception_text():
    record = logging.LogRecord(
        "buyora.worker",
        logging.WARNING,
        __file__,
        10,
        "optional_ai_job_failed",
        (),
        None,
    )
    record.event_fields = {"event": "optional_ai_job_failed", "kind": "image_analysis"}
    payload = json.loads(JsonLogFormatter().format(record))

    assert payload["level"] == "warning"
    assert payload["event"] == "optional_ai_job_failed"
    assert payload["kind"] == "image_analysis"
    assert "traceback" not in payload


def test_staged_failed_ai_call_worker_retry_and_report_pdf_export(
    execution, monkeypatch, caplog
):
    client, factory, settings, payload, product = execution
    sim_failed_before = _sample(
        "buyora_ai_calls_total", {"workflow": "simulation", "outcome": "failed"}
    )
    sim_success_before = _sample(
        "buyora_ai_calls_total", {"workflow": "simulation", "outcome": "success"}
    )
    pdf_success_before = _sample("buyora_pdf_exports_total", {"outcome": "success"})
    pdf_failed_before = _sample("buyora_pdf_exports_total", {"outcome": "failed"})

    run = start(client, payload)

    async def fail_one_persona(_, inputs, profile):
        if profile["id"] == "cod":
            raise ModelFailure("provider_unavailable")
        return verdict(), {
            "latency_ms": 140,
            "input_tokens": 50,
            "output_tokens": 25,
            "cost_usd": 0.001,
        }

    process(factory, settings, fail_one_persona)
    partial = client.get(f"/simulation-runs/{run['id']}").json()
    assert partial["status"] == "partially_failed"
    assert (
        _sample(
            "buyora_ai_calls_total", {"workflow": "simulation", "outcome": "failed"}
        )
        == sim_failed_before + 1
    )

    publish_heartbeat(
        factory,
        "worker-test-1",
        settings,
        ["image_analysis", "market_analysis", "platform_generation"],
    )
    refresh_queue_metrics(factory)
    status_resp = client.get("/api/v1/health/status")
    assert status_resp.status_code == 200
    status_body = status_resp.json()
    assert status_body["queues"]["simulation"]["partially_failed"] == 1
    assert status_body["optional_ai_workers"]["image_analysis"] == 1

    # Explicit worker retry recovers only the failed persona and completes the report.
    retry = client.post(
        f"/simulation-runs/{run['id']}/retry-failed",
        json={"request_id": str(uuid4())},
        headers=ORIGIN,
    )
    assert retry.status_code == 200

    async def recover_persona(_, inputs, profile):
        return verdict(), {
            "latency_ms": 110,
            "input_tokens": 45,
            "output_tokens": 20,
            "cost_usd": 0.0008,
        }

    process(factory, settings, recover_persona)
    completed = client.get(f"/simulation-runs/{run['id']}").json()
    assert completed["status"] == "completed"
    assert (
        _sample(
            "buyora_ai_calls_total", {"workflow": "simulation", "outcome": "success"}
        )
        == sim_success_before + 3
    )

    analytics = client.get(f"/reports/{run['id']}/analytics?offset=0&limit=2")
    assert analytics.status_code == 200
    analytics_body = analytics.json()
    assert analytics_body["completed_count"] == 3
    assert analytics_body["failed_count"] == 0
    assert analytics_body["budget_segments"]
    assert analytics_body["purchase_intent_breakdown"]["distribution"]["count"] == 3

    pdf = client.get(f"/reports/{run['id']}/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert f"buyora-report-{run['id']}.pdf" in pdf.headers["content-disposition"]
    assert pdf.content.startswith(b"%PDF-")
    assert (
        _sample("buyora_pdf_exports_total", {"outcome": "success"})
        == pdf_success_before + 1
    )

    # Verify PDF renderer failure increments failure metric and returns safe 500.
    import app.api.routes.execution as execution_routes

    def explode(_):
        raise RuntimeError("sensitive internal detail")

    monkeypatch.setattr(execution_routes, "render_report_pdf", explode)
    with caplog.at_level(logging.ERROR):
        failed_pdf = client.get(f"/reports/{run['id']}/pdf")
    assert failed_pdf.status_code == 500
    assert "sensitive internal detail" not in failed_pdf.text
    assert (
        _sample("buyora_pdf_exports_total", {"outcome": "failed"})
        == pdf_failed_before + 1
    )

    # Verify cross-user isolation on analytics and PDF endpoints.
    sign_in(client, "intruder-ab4@example.com")
    assert client.get(f"/reports/{run['id']}/analytics").status_code == 404
    assert client.get(f"/reports/{run['id']}/pdf").status_code == 404


def test_optional_image_failure_and_stale_competitor_evidence_are_monitored(
    execution, caplog
):
    _, factory, settings, _, product = execution
    img_fail_before = _sample(
        "buyora_optional_ai_failures_total", {"kind": "image_analysis"}
    )
    stale_before = _sample("buyora_stale_competitor_evidence_warnings_total")

    with factory() as db:
        analysis = ProductImageAnalysis(
            seller_id=product["seller_id"],
            product_id=product["id"],
            original_image_id=1,
            snapshot_storage_key="products/1/example.png",
            language="en",
            status="processing",
        )
        db.add(analysis)
        db.flush()
        res_id = str(uuid4())
        db.add(
            AIRequestReservation(
                id=res_id,
                seller_id=product["seller_id"],
                kind="image_analysis",
                resource_id=analysis.id,
                reserved_tokens=1000,
                policy={
                    "max_input_tokens": 1000,
                    "max_output_tokens": 256,
                    "max_attempts": 1,
                    "timeout_seconds": 30,
                },
                created_at=now(),
            )
        )
        db.flush()
        job_id = str(uuid4())
        token = str(uuid4())
        db.add(
            AIJob(
                id=job_id,
                reservation_id=res_id,
                seller_id=product["seller_id"],
                kind="image_analysis",
                resource_id=analysis.id,
                status="running",
                payload={
                    "budget": {
                        "max_input_tokens": 1000,
                        "max_output_tokens": 256,
                        "max_attempts": 1,
                        "timeout_seconds": 30,
                    }
                },
                configuration=configuration(settings),
                created_at=now(),
                updated_at=now(),
                lease_token=token,
                lease_until=now() + timedelta(seconds=60),
            )
        )
        db.commit()

    def failing_runner(*_):
        raise ModelFailure("provider_unavailable")

    with caplog.at_level(logging.WARNING):
        asyncio.run(
            execute(
                factory,
                settings,
                Gateway(settings),
                (job_id, token, "image_analysis", {"budget": {"timeout_seconds": 30}}),
                runner=failing_runner,
            )
        )
    assert (
        _sample("buyora_optional_ai_failures_total", {"kind": "image_analysis"})
        == img_fail_before + 1
    )

    # Stale competitor evidence triggers warning counter during market analysis.
    from app.services.ai.jobs import perform

    market_payload = {
        "product": {
            "id": product["id"],
            "name": "Canvas bag 1 piece",
            "category": "Accessories",
            "price": "120.00",
            "currency": "BDT",
            "description": "1 piece",
            "features": [],
        },
        "competitors": [
            {
                "id": 1,
                "product_id": product["id"],
                "competitor_name": "Old Shop",
                "product_name": "Canvas bag 1 piece",
                "competitor_description": None,
                "category": "Accessories",
                "price": "130.00",
                "currency": "BDT",
                "offer": None,
                "platform": "facebook",
                "observed_at": date(2025, 1, 1).isoformat(),
                "notes": None,
                "source_url": None,
                "source_note": "Old catalog",
            }
        ],
        "language": "en",
        "budget": {
            "max_input_tokens": 4096,
            "max_output_tokens": 1024,
            "max_attempts": 1,
            "timeout_seconds": 30,
        },
    }
    result = perform(settings, Gateway(settings), "market_analysis", market_payload)
    assert result.data_status == "insufficient_data"
    assert (
        _sample("buyora_stale_competitor_evidence_warnings_total") == stale_before + 1
    )
