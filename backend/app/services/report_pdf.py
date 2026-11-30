"""Build a self-contained PDF from saved report analytics; no provider calls."""

from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


def render_report_pdf(report: dict) -> bytes:
    """Render English PDF; built-in ReportLab fonts do not contain Bangla glyphs."""
    output = BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"Buyora report - {report.get('title', 'Simulation')}",
        author="Buyora",
    )
    base = getSampleStyleSheet()
    body = ParagraphStyle(
        "BuyoraBody",
        parent=base["BodyText"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        alignment=TA_LEFT,
        spaceAfter=4,
    )
    heading = ParagraphStyle(
        "BuyoraHeading",
        parent=base["Heading2"],
        fontName="Helvetica-Bold",
        textColor=colors.HexColor("#183b32"),
        spaceBefore=10,
        spaceAfter=5,
    )
    story = [
        Paragraph("BUYORA · AI-SIMULATED BUYER REPORT", base["Title"]),
        Paragraph(
            escape(str(report.get("title", "Simulation report"))),
            base["Heading1"],
        ),
        Paragraph(
            escape(
                "Fictional AI buyer perspectives. Not actual customer statistics "
                "or a sales forecast."
            ),
            body,
        ),
        Spacer(1, 8),
    ]
    product = report.get("product") or {}
    post = report.get("post") or {}
    story += [Paragraph("Product and promotional post", heading)]
    for label, value in (
        ("Product", product.get("name")),
        ("Category", product.get("category")),
        ("Price", product.get("price")),
        ("Headline", post.get("headline")),
        ("Caption", post.get("body")),
        ("Offer", post.get("offer")),
        ("Call to action", post.get("call_to_action")),
    ):
        if value:
            story.append(Paragraph(f"<b>{label}:</b> {escape(str(value))}", body))
    story += [
        Paragraph("Score distributions", heading),
        Paragraph(
            str(
                report.get(
                    "score_definition",
                    "Scores range from 0 to 100; failed evaluations are excluded.",
                )
            ),
            body,
        ),
    ]
    rows = [["Dimension", "N", "Mean", "Median", "Range"]]
    for name, stats in (report.get("dimension_distributions") or {}).items():
        rows.append(
            [
                name,
                str(stats.get("count", 0)),
                str(stats.get("mean", "—")),
                str(stats.get("median", "—")),
                f"{stats.get('min', '—')}–{stats.get('max', '—')}",
            ]
        )
    table = Table(
        rows, repeatRows=1, colWidths=[55 * mm, 18 * mm, 22 * mm, 22 * mm, 35 * mm]
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#183b32")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#ccd5d1")),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#f3f7f5")],
                ),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(table)
    story += [Paragraph("Persona segments", heading)]
    for segment in report.get("segments", []):
        story.append(
            Paragraph(
                f"<b>{segment['segment']}</b> ({segment['persona_count']} completed): "
                + ", ".join(f"{k} {v}" for k, v in segment["dimension_scores"].items()),
                body,
            )
        )
    for title, key in (
        ("Trust signals", "trust_signals"),
        ("Recurring objections", "objection_groups"),
        ("Recommendations", "recommendations"),
    ):
        story.append(Paragraph(title, heading))
        values = report.get(key) or []
        if not values:
            story.append(Paragraph("No saved findings.", body))
        for item in values:
            if isinstance(item, dict):
                text = (
                    item.get("title")
                    or item.get("topic")
                    or item.get("label")
                    or str(item)
                )
                detail = (
                    item.get("detail")
                    or item.get("frequency")
                    or item.get("assessment")
                    or ""
                )
                story.append(
                    Paragraph(
                        f"<b>{escape(str(text))}</b> — {escape(str(detail))}", body
                    )
                )
            else:
                story.append(Paragraph(escape(str(item)), body))
    optional = report.get("optional_analyses") or {}
    for title, key, provenance in (
        ("Product image findings", "image_insights", "image_revision"),
        ("Market comparisons", "market_comparisons", "input_snapshot"),
    ):
        entries = optional.get(key) or []
        if entries:
            story.append(Paragraph(title, heading))
            for item in entries:
                result = item.get("result") or {}
                source = (result.get("metadata") or {}).get("source", "legacy/unknown")
                story.append(
                    Paragraph(
                        escape(
                            f"Analysis #{item.get('id')} · completed "
                            f"{item.get('completed_at')} · source {source}"
                        ),
                        body,
                    )
                )
                if provenance == "image_revision":
                    story.append(
                        Paragraph(
                            escape(
                                f"Image revision: "
                                f"{item.get('image_revision') or 'unknown'}"
                            ),
                            body,
                        )
                    )
                else:
                    snapshot = item.get("input_snapshot") or {}
                    for competitor in snapshot.get("competitors", []):
                        source = (
                            competitor.get("source_url")
                            or competitor.get("source_note")
                            or "source unknown"
                        )
                        story.append(
                            Paragraph(
                                escape(
                                    f"Seller-supplied observation: "
                                    f"{competitor.get('competitor_name')} · "
                                    f"{source} · "
                                    f"observed {competitor.get('observed_at')}"
                                ),
                                body,
                            )
                        )
                for value in result.get("suggestions", []) + result.get(
                    "marketing_recommendations", []
                ):
                    story.append(Paragraph(escape(f"• {value}"), body))
                for limitation in result.get("limitations", []):
                    story.append(Paragraph(escape(f"Limitation: {limitation}"), body))
    story += [
        Spacer(1, 8),
        Paragraph(
            escape(
                f"Method: {report.get('rules_version') or 'unknown'} · "
                f"Prompt: {report.get('prompt_version') or 'unknown'} · "
                f"Model: {report.get('model') or 'unknown'}"
            ),
            body,
        ),
        Paragraph(
            escape(
                f"Created: {report.get('created_at')} · "
                f"Completed: {report.get('completed_at') or 'incomplete'} · "
                f"Evaluations: {report.get('completed_count', 0)} completed / "
                f"{report.get('failed_count', 0)} failed"
            ),
            body,
        ),
    ]
    document.build(story)
    return output.getvalue()
