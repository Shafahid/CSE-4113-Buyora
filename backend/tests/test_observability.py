import json
import logging

from prometheus_client import generate_latest

from app.services.observability import (
    JsonLogFormatter,
    record_ai_call,
    record_pdf_export,
    record_stale_competitor_warning,
    record_worker_loop_failure,
)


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
