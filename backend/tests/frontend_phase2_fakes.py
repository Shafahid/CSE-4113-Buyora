"""Explicit, credit-free optional-AI doubles for browser tests only."""

import json
from datetime import UTC, datetime
from pathlib import Path

from app.models import MarketAnalysis, PlatformVariant, PlatformVariantRevision
from app.models.product_image_analysis import ProductImageAnalysis
from app.services.processing_admission import (
    DurableProcessingAdmission,
    get_processing_admission,
)

FIXTURES = Path(__file__).resolve().parents[2] / "docs" / "phase2" / "fixtures"


class BrowserTestAdmission(DurableProcessingAdmission):
    def verify_ready(self, db, kind):
        pass

    def enqueue(self, db, kind, resource_id):
        timestamp = datetime.now(UTC)
        metadata = {
            "source": "ai",
            "model": "browser-test-double",
            "prompt_version": "fixture-only-v1",
            "evaluated_at": timestamp.isoformat(),
            "warnings": ["Test fixture: no live AI model was called."],
        }
        if kind == "platform_generation":
            row = db.get(PlatformVariant, resource_id)
            row.status = "ready"
            db.add(
                PlatformVariantRevision(
                    variant_id=row.id,
                    revision_number=1,
                    origin="ai",
                    headline=f"Canvas bag for {row.platform}",
                    body=f"Fixture caption for {row.platform}: everyday canvas bag.",
                    call_to_action="Ask about delivery.",
                    hashtags=["#canvas"],
                )
            )
        else:
            model = ProductImageAnalysis if kind == "image_analysis" else MarketAnalysis
            row = db.get(model, resource_id)
            fixture = (
                "image_insight" if kind == "image_analysis" else "market_comparison"
            )
            result = json.loads((FIXTURES / f"{fixture}.json").read_text("utf8"))[
                "payload"
            ]
            result["metadata"] = metadata
            row.analysis_result = result
            row.status = "completed"
            row.completed_at = timestamp
        row.updated_at = timestamp
        row.processing_metadata = metadata


def configure_phase2_fakes(app):
    app.dependency_overrides[get_processing_admission] = lambda: BrowserTestAdmission()
