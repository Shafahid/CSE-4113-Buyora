"""Export deterministic, credential-free schemas and example fixtures for handover."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.routes.competitor_evidence import EvidenceResponse  # noqa: E402
from app.api.routes.health import HealthStatusResponse  # noqa: E402
from app.api.routes.image_analyses import AnalysisResponse  # noqa: E402
from app.api.routes.market_analyses import MarketResponse  # noqa: E402
from app.api.routes.platform_variants import VariantResponse  # noqa: E402
from app.api.routes.products import ImageCreated, ImageResponse  # noqa: E402
from app.core.config import BACKEND_DIR, Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.schemas.execution import ReportAnalytics, ReportComparison  # noqa: E402
from app.schemas.phase2 import OptionalAnalyses  # noqa: E402
from app.services.image_analysis import ImageAnalysisResult  # noqa: E402
from app.services.market_analysis import MarketInput, MarketResult, price_observations  # noqa: E402
from app.services.platform_content import PlatformGenerationResult  # noqa: E402

DESTINATION = BACKEND_DIR.parent / "docs/phase2"
MODELS = {
    "image_insight": ImageAnalysisResult,
    "competitor_evidence": EvidenceResponse,
    "market_input": MarketInput,
    "market_comparison": MarketResult,
    "platform_variant": PlatformGenerationResult,
    "advanced_report": OptionalAnalyses,
    "report_analytics": ReportAnalytics,
    "report_comparison": ReportComparison,
    "health_status": HealthStatusResponse,
    "image_created": ImageCreated,
    "image_reference": ImageResponse,
    "image_analysis_response": AnalysisResponse,
    "market_response": MarketResponse,
    "platform_response": VariantResponse,
}


def fixture_payloads():
    finding = {"assessment": "good", "feedback": "Example: the product is visible."}
    image = {
        key: finding.copy()
        for key in (
            "clarity",
            "lighting",
            "composition",
            "background",
            "text_readability",
            "product_consistency",
        )
    } | {"suggestions": ["Example: use a plain background."]}
    evidence = {
        "id": 1,
        "seller_id": 1,
        "product_id": 1,
        "competitor_name": "Example Store",
        "product_name": "Canvas bag",
        "competitor_description": None,
        "category": "Accessories",
        "price": "125.00",
        "currency": "BDT",
        "offer": None,
        "platform": "facebook",
        "source_url": "https://example.com/listing",
        "source_note": "Seller-entered example; not independently verified",
        "observed_at": "2026-11-28",
        "notes": None,
        "created_at": "2026-11-28T06:00:00Z",
        "updated_at": "2026-11-28T06:00:00Z",
        "deleted_at": None,
    }
    market_input = {
        "product": {
            "id": 1,
            "name": "Canvas bag",
            "category": "Accessories",
            "price": "120.00",
            "currency": "BDT",
            "description": None,
            "features": [],
        },
        "competitors": [
            {
                key: evidence[key]
                for key in (
                    "id",
                    "product_id",
                    "competitor_name",
                    "product_name",
                    "competitor_description",
                    "category",
                    "price",
                    "currency",
                    "offer",
                    "platform",
                    "observed_at",
                    "notes",
                    "source_url",
                    "source_note",
                )
            }
        ],
        "language": "en",
    }
    market = {
        "feature_comparison": "Example only: compare seller-supplied descriptions.",
        "offer_comparison": "No offers were supplied.",
        "competitive_strengths": [],
        "competitive_weaknesses": [],
        "marketing_recommendations": ["Show the bag dimensions."],
        "limitations": ["Example data; no live market research was performed."],
    }
    image = ImageAnalysisResult.model_validate(image).model_dump(mode="json")
    market = MarketResult.model_validate(market).model_dump(mode="json")
    market_input = MarketInput.model_validate(market_input).model_dump(mode="json")
    times = {
        "created_at": "2026-11-28T06:00:00Z",
        "updated_at": "2026-11-28T06:00:00Z",
        "completed_at": "2026-11-28T06:00:00Z",
    }
    return {
        "image_created": {"id": 1, "product_id": 1, "sort_order": 0},
        "image_reference": {
            "id": 1,
            "sort_order": 0,
            "url": "https://example.com/private-example?token=example-only",
            "image_revision": "a" * 64,
        },
        "image_analysis_response": {
            "id": 1,
            "product_id": 1,
            "original_image_id": 1,
            "language": "en",
            "status": "completed",
            "analysis_result": image,
            "error_message": None,
            "processing_available": False,
            "image_revision": "a" * 64,
            "is_current_image": True,
            **times,
        },
        "market_response": {
            "id": 1,
            "product_id": 1,
            "language": "en",
            "status": "completed",
            "input_snapshot": market_input,
            "analysis_result": market,
            "error_message": None,
            "price_observations": price_observations(
                MarketInput.model_validate(market_input)
            ),
            **times,
        },
        "platform_response": {
            "id": 1,
            "source_version_id": 1,
            "platform": "facebook",
            "language": "en",
            "preferences": None,
            "status": "ready",
            "error_message": None,
            "created_at": times["created_at"],
            "updated_at": times["updated_at"],
            "latest_revision": {
                "id": 1,
                "variant_id": 1,
                "revision_number": 1,
                "origin": "seller",
                "created_at": times["created_at"],
                "headline": "Canvas bag",
                "body": "Example seller-authored caption",
            },
        },
        "image_insight": image,
        "competitor_evidence": evidence,
        "market_input": market_input,
        "market_comparison": market,
        "platform_variant": {
            "content": {
                "headline": "Everyday canvas bag",
                "body": "Example caption: BDT 120.",
                "offer": None,
                "call_to_action": "Message us for details",
                "hashtags": ["example"],
            },
            "warnings": ["Example only; no provider was called."],
        },
        # Stage 1 freezes attachments, while Stage 3 owns advanced metrics/PDFs.
        "advanced_report": {
            "image_insights": [
                {
                    "id": 1,
                    "completed_at": "2026-11-28T06:00:00Z",
                    "result": image,
                    "image_revision": "a" * 64,
                }
            ],
            "market_comparisons": [
                {
                    "id": 1,
                    "completed_at": "2026-11-28T06:00:00Z",
                    "result": market,
                    "input_snapshot": market_input,
                }
            ],
        },
        "report_analytics": {
            "schema_version": "1.0",
            "simulation_label": (
                "AI-simulated buyer perspectives; not actual customer statistics"
            ),
            "report_id": "11111111-1111-1111-1111-111111111111",
            "title": "Canvas bag",
            "coverage": {"completed": 2, "total": 3, "failed": 1},
            "score_definition": (
                "0-100; arithmetic means over completed evaluations only; "
                "failed evaluations excluded"
            ),
            "rules_version": "buyer-perspectives-v2",
            "prompt_version": "buyer-evaluator-v2.3",
            "model": "example-model",
            "persona_count": 3,
            "completed_count": 2,
            "failed_count": 1,
            "dimension_distributions": {
                "Interest": {
                    "count": 2,
                    "mean": 75.0,
                    "median": 75.0,
                    "min": 70.0,
                    "max": 80.0,
                },
                "Relevance": {
                    "count": 2,
                    "mean": 72.0,
                    "median": 72.0,
                    "min": 68.0,
                    "max": 76.0,
                },
                "Value": {
                    "count": 2,
                    "mean": 70.0,
                    "median": 70.0,
                    "min": 65.0,
                    "max": 75.0,
                },
                "Price fit": {
                    "count": 2,
                    "mean": 68.0,
                    "median": 68.0,
                    "min": 60.0,
                    "max": 76.0,
                },
                "Trust": {
                    "count": 2,
                    "mean": 64.0,
                    "median": 64.0,
                    "min": 58.0,
                    "max": 70.0,
                },
                "Clarity": {
                    "count": 2,
                    "mean": 74.0,
                    "median": 74.0,
                    "min": 70.0,
                    "max": 78.0,
                },
                "Purchase intent": {
                    "count": 2,
                    "mean": 66.0,
                    "median": 66.0,
                    "min": 54.0,
                    "max": 78.0,
                },
            },
            "segments": [
                {
                    "segment": "Budget student",
                    "persona_count": 1,
                    "dimension_scores": {
                        "Interest": 70.0,
                        "Relevance": 68.0,
                        "Value": 65.0,
                        "Price fit": 60.0,
                        "Trust": 58.0,
                        "Clarity": 70.0,
                        "Purchase intent": 54.0,
                    },
                },
                {
                    "segment": "Busy professional",
                    "persona_count": 1,
                    "dimension_scores": {
                        "Interest": 80.0,
                        "Relevance": 76.0,
                        "Value": 75.0,
                        "Price fit": 76.0,
                        "Trust": 70.0,
                        "Clarity": 78.0,
                        "Purchase intent": 78.0,
                    },
                },
            ],
            "budget_segments": [
                {
                    "segment": "High budget sensitivity",
                    "persona_count": 1,
                    "dimension_scores": {
                        "Interest": 70.0,
                        "Relevance": 68.0,
                        "Value": 65.0,
                        "Price fit": 60.0,
                        "Trust": 58.0,
                        "Clarity": 70.0,
                        "Purchase intent": 54.0,
                    },
                },
                {
                    "segment": "Low budget sensitivity",
                    "persona_count": 1,
                    "dimension_scores": {
                        "Interest": 80.0,
                        "Relevance": 76.0,
                        "Value": 75.0,
                        "Price fit": 76.0,
                        "Trust": 70.0,
                        "Clarity": 78.0,
                        "Purchase intent": 78.0,
                    },
                },
            ],
            "trust_signals": {
                "price": {
                    "supplied": True,
                    "visible": True,
                    "negative": False,
                    "source": "post",
                    "evidence": ["Price BDT 120"],
                },
                "delivery_cost": {
                    "supplied": False,
                    "visible": False,
                    "negative": False,
                    "source": None,
                    "evidence": [],
                },
            },
            "trust_breakdown": {
                "distribution": {
                    "count": 2,
                    "mean": 64.0,
                    "median": 64.0,
                    "min": 58.0,
                    "max": 70.0,
                },
                "supplied_cues": ["price"],
                "visible_cues": ["price"],
                "missing_cues": ["delivery_cost"],
                "negative_cues": [],
                "visibility_rate": 0.5,
            },
            "purchase_intent": {
                "count": 2,
                "mean": 66.0,
                "median": 66.0,
                "min": 54.0,
                "max": 78.0,
            },
            "purchase_intent_breakdown": {
                "distribution": {
                    "count": 2,
                    "mean": 66.0,
                    "median": 66.0,
                    "min": 54.0,
                    "max": 78.0,
                },
                "tiers": {"high": 1, "moderate": 0, "low": 1},
                "tier_definitions": (
                    "high >= 76, moderate 60-75, low < 60 (AI-simulated scores)"
                ),
                "top_blockers": [
                    {
                        "topic": "delivery_cost",
                        "frequency": 1,
                        "sample_questions": ["What is the courier fee outside Dhaka?"],
                    }
                ],
            },
            "objection_groups": [
                {
                    "topic": "delivery_cost",
                    "frequency": 1,
                    "persona_ids": ["budget"],
                    "questions": ["What is the courier fee outside Dhaka?"],
                    "evidence": ["Price BDT 120"],
                }
            ],
            "information_gaps": [
                {
                    "topic": "delivery_cost",
                    "status": "missing_from_product_and_post",
                    "frequency": 1,
                    "sample_questions": ["What is the courier fee outside Dhaka?"],
                }
            ],
            "recommendations": [
                {
                    "id": "delivery_cost",
                    "title": "Show the total delivery cost",
                    "detail": (
                        "1 completed perspective(s) asked about this topic. "
                        "Verify the seller-supplied details before publishing."
                    ),
                    "priority": "High priority",
                    "frequency": 1,
                }
            ],
            "optional_analyses": {
                "schema_version": "1.0",
                "image_insights": [
                    {
                        "schema_version": "1.0",
                        "id": 1,
                        "completed_at": "2026-11-28T06:00:00Z",
                        "result": image,
                        "input_snapshot": None,
                        "image_revision": "a" * 64,
                    }
                ],
                "market_comparisons": [
                    {
                        "schema_version": "1.0",
                        "id": 1,
                        "completed_at": "2026-11-28T06:00:00Z",
                        "result": market,
                        "input_snapshot": market_input,
                        "image_revision": None,
                    }
                ],
            },
            "created_at": times["created_at"],
            "completed_at": times["completed_at"],
            "product": {
                "name": "Canvas bag",
                "category": "Accessories",
                "price": "120.00",
                "currency": "BDT",
            },
            "post": {
                "headline": "Canvas bag",
                "body": "Example caption: BDT 120.",
                "platform": "facebook",
            },
            "reactions": [
                {
                    "persona": {
                        "id": "budget",
                        "name": "Nadia",
                        "role": "Budget student",
                        "budget": "High sensitivity",
                    },
                    "scores": [70, 68, 65, 60, 58, 70, 54],
                    "comment": "Example simulated reaction asking about delivery cost.",
                    "objections": ["What is the courier fee outside Dhaka?"],
                    "status": "complete",
                }
            ],
            "reaction_pagination": {"offset": 0, "limit": 50, "total": 3},
        },
        "report_comparison": {
            "reports": [
                {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "title": "Canvas bag v1",
                    "persona_count": 5,
                    "overall_score": 68.4,
                    "created_at": times["created_at"],
                },
                {
                    "id": "22222222-2222-2222-2222-222222222222",
                    "title": "Canvas bag v2",
                    "persona_count": 10,
                    "overall_score": 76.1,
                    "created_at": "2026-11-29T06:00:00Z",
                },
            ],
            "dimensions": [
                {
                    "dimension": "Interest",
                    "values": {
                        "11111111-1111-1111-1111-111111111111": 70.0,
                        "22222222-2222-2222-2222-222222222222": 78.0,
                    },
                    "difference": 8.0,
                }
            ],
            "persona_count_difference": 5,
            "overall_score_difference": 7.7,
            "simulation_label": (
                "AI-simulated buyer perspectives; not actual customers"
            ),
            "score_definition": (
                "Arithmetic mean of completed persona scores (0-100); "
                "failed evaluations excluded"
            ),
            "rules_versions": ["buyer-perspectives-v2", "buyer-perspectives-v2"],
            "completed_counts": [5, 10],
            "prompt_versions": ["buyer-evaluator-v2.3", "buyer-evaluator-v2.3"],
            "comparison_notes": [
                "Persona counts differ (5 vs 10); compare means with caution."
            ],
        },
        "health_status": {
            "status": "ok",
            "database": "ok",
            "queues": {
                "simulation": {"queued": 0, "running": 0, "completed": 2},
                "persona_adaptation": {"completed": 1},
                "optional_ai": {"queued": 0, "completed": 1},
            },
            "optional_ai_workers": {
                "image_analysis": 1,
                "market_analysis": 1,
                "platform_generation": 1,
            },
        },
    }


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main():
    settings = Settings(
        _env_file=None,
        database_url="postgresql://fixture:fixture@localhost/buyora",
        migration_database_url=None,
        cors_origins=["http://localhost:3000"],
        session_cookie_name="buyora_session",
        session_cookie_secure=False,
        session_cookie_samesite="lax",
    )
    write_json(DESTINATION / "openapi.json", create_app(settings).openapi())
    for name, payload in fixture_payloads().items():
        model = MODELS[name]
        validated = model.model_validate(payload).model_dump(mode="json")
        write_json(
            DESTINATION / f"fixtures/{name}.json",
            {
                "example_only": True,
                "schema": model.__name__,
                "payload": validated,
            },
        )
        write_json(
            DESTINATION / f"schemas/{name}.schema.json", model.model_json_schema()
        )
    print("Exported Phase 2 OpenAPI, versioned schemas and example-only fixtures.")


if __name__ == "__main__":
    main()
