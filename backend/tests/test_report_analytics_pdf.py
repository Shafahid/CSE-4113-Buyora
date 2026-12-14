from datetime import UTC, datetime
from types import SimpleNamespace

from app.schemas.execution import ReportAnalytics, ReportComparison
from app.services.report_pdf import render_report_pdf
from app.services.report_queries import advanced_analytics, compare_reports


def sample_run(
    run_id="run-1",
    status="completed",
    *,
    with_optional=False,
    bangla=False,
    rules_version="buyer-perspectives-v2",
):
    trust_signals = {
        "price": {
            "supplied": True,
            "visible": True,
            "negative": False,
            "source": "post",
            "evidence": ["BDT 120"],
        },
        "delivery_cost": {
            "supplied": False,
            "visible": False,
            "negative": False,
            "source": None,
            "evidence": [],
        },
        "returns": {
            "supplied": True,
            "visible": False,
            "negative": True,
            "source": "product",
            "evidence": ["No return after opening"],
        },
    }
    optional = {
        "schema_version": "1.0",
        "image_insights": (
            [
                {
                    "schema_version": "1.0",
                    "id": 7,
                    "completed_at": "2026-11-30T06:00:00Z",
                    "image_revision": "a" * 64,
                    "result": {
                        "schema_version": "1.0",
                        "clarity": {
                            "assessment": "good",
                            "severity": "low",
                            "observation": "Product edges are sharp & readable.",
                            "feedback": "Clear product focus.",
                        },
                        "lighting": {
                            "assessment": "fair",
                            "severity": "medium",
                            "observation": "Mild shadow on right side.",
                            "feedback": "Use softer side fill.",
                        },
                        "composition": {
                            "assessment": "good",
                            "feedback": "Centered framing.",
                        },
                        "background": {
                            "assessment": "fair",
                            "feedback": "Simplify table props.",
                        },
                        "text_readability": {
                            "assessment": "good",
                            "feedback": "Label is legible.",
                        },
                        "product_consistency": {
                            "assessment": "good",
                            "feedback": "Matches caption color & shape.",
                        },
                        "suggestions": ["Use plain backdrop & higher contrast"],
                        "metadata": {
                            "source": "ai",
                            "model": "google/gemini-3.8-flash",
                            "prompt_version": "image-presentation-v1",
                        },
                    },
                }
            ]
            if with_optional
            else []
        ),
        "market_comparisons": (
            [
                {
                    "schema_version": "1.0",
                    "id": 9,
                    "completed_at": "2026-11-30T06:05:00Z",
                    "input_snapshot": {
                        "competitors": [
                            {
                                "competitor_name": "Dhaka Bags & Co",
                                "product_name": "Canvas bag 1 piece",
                                "price": "150.00",
                                "currency": "BDT",
                                "offer": "Free pouch",
                                "observed_at": "2026-11-28",
                                "source_url": "https://example.com/bag",
                            }
                        ]
                    },
                    "result": {
                        "schema_version": "1.0",
                        "data_status": "sufficient_data",
                        "feature_comparison": "Both are 1-piece canvas bags.",
                        "offer_comparison": "Competitor includes pouch.",
                        "competitive_strengths": ["Lower unit price than #1."],
                        "competitive_weaknesses": [],
                        "marketing_recommendations": ["Highlight sturdy strap."],
                        "limitations": ["Seller-provided observation only."],
                        "metadata": {"source": "ai"},
                    },
                }
            ]
            if with_optional
            else []
        ),
    }
    product_name = "ক্যানভাস ব্যাগ & Tote" if bangla else "Canvas Bag & Tote <M>"
    caption = (
        "দৈনন্দিন ব্যবহারের জন্য টেকসই ক্যানভাস ব্যাগ। দাম ১২০ টাকা। " * 80
        if bangla
        else "A long caption with price & delivery details <verified>. " * 200
    )
    return SimpleNamespace(
        id=run_id,
        status=status,
        expected_personas=3,
        model="example-model",
        rules_version=rules_version,
        created_at=datetime(2026, 11, 30, tzinfo=UTC),
        completed_at=datetime(2026, 11, 30, tzinfo=UTC),
        inputs={
            "product": {
                "name": product_name,
                "category": "Accessories",
                "price": "120.00",
            },
            "post": {"headline": product_name, "body": caption},
            "personas": [
                {"id": "p1", "role": "Budget buyer", "budget": "High sensitivity"},
                {"id": "p2", "role": "Budget buyer", "budget": "High sensitivity"},
                {"id": "p3", "role": "Gift buyer", "budget": "Medium sensitivity"},
            ],
            "optional_analyses": optional,
        },
        report={
            "title": product_name,
            "promptVersion": "buyer-evaluator-v2.3",
            "coverage": {"completed": 2, "failed": 1},
            "reactions": [
                {
                    "status": "complete",
                    "scores": [80, 70, 60, 50, 40, 30, 82],
                    "objections": ["Delivery charge unclear"],
                },
                {
                    "status": "complete",
                    "scores": [60, 70, 80, 90, 50, 60, 55],
                    "objections": [],
                },
                {"status": "failed", "scores": None},
            ],
            "trustSignals": trust_signals,
            "objectionGroups": [
                {
                    "topic": "delivery_cost",
                    "frequency": 1,
                    "questions": ["How much is delivery outside Dhaka?"],
                }
            ],
            "recommendations": [
                {"title": "Show delivery cost", "detail": "Add courier fee"}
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
    assert result["budget_segments"][0]["segment"] == "High budget sensitivity"
    assert result["budget_segments"][0]["persona_count"] == 2
    assert result["trust_breakdown"]["missing_cues"] == ["delivery_cost"]
    assert result["trust_breakdown"]["negative_cues"] == ["returns"]
    assert result["purchase_intent_breakdown"]["tiers"] == {
        "high": 1,
        "moderate": 0,
        "low": 1,
    }
    assert result["information_gaps"][0]["topic"] == "delivery_cost"
    assert result["reaction_total"] == 3
    validated = ReportAnalytics.model_validate(
        {
            **result,
            "reaction_pagination": {"offset": 0, "limit": 50, "total": 3},
        }
    )
    assert validated.trust_signals["price"]["visible"] is True


def test_analytics_handles_missing_legacy_trust_signals_and_optional_sections():
    run = sample_run()
    run.report.pop("trustSignals")
    run.inputs.pop("optional_analyses")
    result = advanced_analytics(run)
    assert result["trust_signals"] == {}
    assert result["optional_analyses"] == {
        "schema_version": "1.0",
        "image_insights": [],
        "market_comparisons": [],
    }
    ReportAnalytics.model_validate(
        {
            **result,
            "reaction_pagination": {"offset": 0, "limit": 50, "total": 3},
        }
    )


def test_comparison_identifies_scoring_method_versions_and_varied_counts():
    first = sample_run("a", rules_version="buyer-perspectives-v1")
    second = sample_run("b", rules_version="buyer-perspectives-v2")
    second.expected_personas = 10
    data = compare_reports([first, second])
    assert data["rules_versions"] == [
        "buyer-perspectives-v1",
        "buyer-perspectives-v2",
    ]
    assert data["persona_count_difference"] == 7
    assert data["completed_counts"] == [2, 2]
    assert len(data["comparison_notes"]) == 2
    assert "failed evaluations excluded" in data["score_definition"]
    ReportComparison.model_validate(data)


def test_pdf_renders_long_captions_optional_findings_special_chars_and_bangla():
    minimal_pdf = render_report_pdf(advanced_analytics(sample_run()))
    assert minimal_pdf.startswith(b"%PDF-")
    assert len(minimal_pdf) > 1500

    rich_pdf = render_report_pdf(advanced_analytics(sample_run(with_optional=True)))
    assert rich_pdf.startswith(b"%PDF-")
    assert len(rich_pdf) > len(minimal_pdf)

    bangla_pdf = render_report_pdf(
        advanced_analytics(sample_run(with_optional=True, bangla=True))
    )
    assert bangla_pdf.startswith(b"%PDF-")
    assert len(bangla_pdf) > 1500
