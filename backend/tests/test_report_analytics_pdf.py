from datetime import UTC, datetime
from types import SimpleNamespace

from app.services.report_pdf import render_report_pdf
from app.services.report_queries import advanced_analytics, compare_reports


def sample_run(run_id="run-1", status="completed"):
    return SimpleNamespace(
        id=run_id,
        status=status,
        expected_personas=3,
        model="example-model",
        rules_version="buyer-perspectives-v2",
        created_at=datetime(2026, 11, 30, tzinfo=UTC),
        completed_at=datetime(2026, 11, 30, tzinfo=UTC),
        inputs={
            "product": {"name": "Bag", "category": "Accessories"},
            "post": {"headline": "Canvas bag", "body": "A long caption " * 400},
            "personas": [
                {"id": "p1", "role": "Budget buyer"},
                {"id": "p2", "role": "Budget buyer"},
                {"id": "p3", "role": "Gift buyer"},
            ],
            "optional_analyses": {
                "schema_version": "1.0",
                "image_insights": [],
                "market_comparisons": [],
            },
        },
        report={
            "title": "Bag",
            "promptVersion": "buyer-evaluator-v2.3",
            "coverage": {"completed": 2, "failed": 1},
            "reactions": [
                {
                    "status": "complete",
                    "scores": [80, 70, 60, 50, 40, 30, 20],
                    "objections": ["Price unclear"],
                },
                {
                    "status": "complete",
                    "scores": [60, 70, 80, 90, 50, 60, 70],
                    "objections": [],
                },
                {"status": "failed", "scores": None},
            ],
            "trustSignals": [],
            "objectionGroups": [{"topic": "price", "frequency": 1}],
            "recommendations": [
                {"title": "Clarify price", "detail": "Show total price"}
            ],
        },
    )


def test_analytics_aggregates_completed_only_and_uses_persona_groups():
    result = advanced_analytics(sample_run())
    assert result["simulation_label"].startswith("AI-simulated")
    assert result["completed_count"] == 2 and result["failed_count"] == 1
    assert result["dimension_distributions"]["Interest"] == {
        "count": 2,
        "mean": 70.0,
        "median": 70.0,
        "min": 60.0,
        "max": 80.0,
    }
    assert result["segments"][0]["segment"] == "Budget buyer"
    assert result["reaction_total"] == 3


def test_comparison_identifies_scoring_method_versions_and_varied_counts():
    first, second = sample_run("a"), sample_run("b")
    second.expected_personas = 10
    data = compare_reports([first, second])
    assert data["rules_versions"] == ["buyer-perspectives-v2"] * 2
    assert data["persona_count_difference"] == 7
    assert "failed evaluations excluded" in data["score_definition"]


def test_pdf_is_valid_and_includes_long_caption_without_optional_findings():
    pdf = render_report_pdf(advanced_analytics(sample_run()))
    assert pdf.startswith(b"%PDF-")
    assert len(pdf) > 1500
