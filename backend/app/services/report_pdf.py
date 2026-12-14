"""Build a self-contained PDF from saved report analytics; no provider calls."""

import os
import re
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

_BANGLA_RE = re.compile(r"[\u0980-\u09FF]")
_UNICODE_FONT_NAME = "BuyoraBangla"
_FONT_CANDIDATES = (
    "/usr/share/fonts/truetype/lohit-bengali/Lohit-Bengali.ttf",
    "/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
    "C:/Windows/Fonts/Nirmala.ttf",
    "C:/Windows/Fonts/vrinda.ttf",
)
_IMAGE_DIMENSIONS = (
    ("clarity", "Clarity"),
    ("lighting", "Lighting"),
    ("composition", "Composition"),
    ("background", "Background"),
    ("text_readability", "Text readability"),
    ("product_consistency", "Product consistency"),
)


def _contains_bangla(value) -> bool:
    if isinstance(value, str):
        return bool(_BANGLA_RE.search(value))
    if isinstance(value, dict):
        return any(_contains_bangla(v) for v in value.values())
    if isinstance(value, list):
        return any(_contains_bangla(v) for v in value)
    return False


def _register_bangla_font() -> str | None:
    if _UNICODE_FONT_NAME in pdfmetrics.getRegisteredFontNames():
        return _UNICODE_FONT_NAME
    configured = os.environ.get("BUYORA_PDF_FONT_PATH")
    candidates = ([configured] if configured else []) + list(_FONT_CANDIDATES)
    for raw_path in candidates:
        if not raw_path:
            continue
        path = Path(raw_path)
        if not path.is_file():
            continue
        try:
            pdfmetrics.registerFont(TTFont(_UNICODE_FONT_NAME, str(path)))
            return _UNICODE_FONT_NAME
        except Exception:
            continue
    return None


def _text(value) -> str:
    return escape(str(value))


def render_report_pdf(report: dict) -> bytes:
    """Render a deterministic PDF report; uses a Bangla TTF font when available."""
    has_bangla = _contains_bangla(report)
    bangla_font = _register_bangla_font() if has_bangla else None
    body_font = bangla_font or "Helvetica"
    heading_font = bangla_font or "Helvetica-Bold"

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
    title_style = ParagraphStyle(
        "BuyoraTitle",
        parent=base["Title"],
        fontName=heading_font,
    )
    subtitle_style = ParagraphStyle(
        "BuyoraSubtitle",
        parent=base["Heading1"],
        fontName=heading_font,
    )
    body = ParagraphStyle(
        "BuyoraBody",
        parent=base["BodyText"],
        fontName=body_font,
        fontSize=9,
        leading=13,
        alignment=TA_LEFT,
        spaceAfter=4,
    )
    heading = ParagraphStyle(
        "BuyoraHeading",
        parent=base["Heading2"],
        fontName=heading_font,
        textColor=colors.HexColor("#183b32"),
        spaceBefore=10,
        spaceAfter=5,
    )

    story = [
        Paragraph("BUYORA · AI-SIMULATED BUYER REPORT", title_style),
        Paragraph(_text(report.get("title", "Simulation report")), subtitle_style),
        Paragraph(
            _text(
                report.get("simulation_label")
                or "Fictional AI buyer perspectives. Not actual customer statistics "
                "or a sales forecast."
            ),
            body,
        ),
        Spacer(1, 8),
    ]

    product = report.get("product") or {}
    post = report.get("post") or {}
    story.append(Paragraph("Product and promotional post", heading))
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
            story.append(Paragraph(f"<b>{_text(label)}:</b> {_text(value)}", body))

    story += [
        Paragraph("Score distributions", heading),
        Paragraph(
            _text(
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
                str(name),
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
                ("FONTNAME", (0, 0), (-1, -1), body_font),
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

    intent_breakdown = report.get("purchase_intent_breakdown") or {}
    tiers = intent_breakdown.get("tiers") or {}
    if tiers:
        story.append(Paragraph("Purchase intent breakdown", heading))
        story.append(
            Paragraph(
                _text(
                    f"High intent (>=76): {tiers.get('high', 0)} · "
                    f"Moderate (60-75): {tiers.get('moderate', 0)} · "
                    f"Low (<60): {tiers.get('low', 0)}"
                ),
                body,
            )
        )

    budget_segments = report.get("budget_segments") or []
    if budget_segments:
        story.append(Paragraph("Budget sensitivity segments", heading))
        for segment in budget_segments:
            scores_summary = ", ".join(
                f"{_text(k)} {_text(v)}"
                for k, v in (segment.get("dimension_scores") or {}).items()
            )
            story.append(
                Paragraph(
                    f"<b>{_text(segment.get('segment', 'Segment'))}</b> "
                    f"({_text(segment.get('persona_count', 0))} completed): "
                    f"{scores_summary}",
                    body,
                )
            )

    segments = report.get("segments") or []
    if segments:
        story.append(Paragraph("Persona segments", heading))
        for segment in segments:
            scores_summary = ", ".join(
                f"{_text(k)} {_text(v)}"
                for k, v in (segment.get("dimension_scores") or {}).items()
            )
            story.append(
                Paragraph(
                    f"<b>{_text(segment.get('segment', 'Segment'))}</b> "
                    f"({_text(segment.get('persona_count', 0))} completed): "
                    f"{scores_summary}",
                    body,
                )
            )

    story.append(Paragraph("Trust signals", heading))
    trust_signals = report.get("trust_signals")
    if isinstance(trust_signals, dict) and trust_signals:
        for cue, details in sorted(trust_signals.items()):
            if isinstance(details, dict):
                status = (
                    "visible in caption"
                    if details.get("visible")
                    else "in product info only"
                    if details.get("supplied")
                    else "not supplied"
                )
                if details.get("negative"):
                    status += " (negative policy stated)"
                evidence = "; ".join(
                    str(e) for e in (details.get("evidence") or [])[:2]
                )
                line = f"<b>{_text(cue)}</b> — {_text(status)}"
                if evidence:
                    line += f" · Evidence: {_text(evidence)}"
                story.append(Paragraph(line, body))
            else:
                story.append(Paragraph(f"<b>{_text(cue)}</b> — {_text(details)}", body))
    elif isinstance(trust_signals, list) and trust_signals:
        for item in trust_signals:
            story.append(Paragraph(_text(item), body))
    else:
        story.append(Paragraph("No saved trust signals.", body))

    information_gaps = report.get("information_gaps") or []
    if information_gaps:
        story.append(Paragraph("Recurring information gaps", heading))
        for gap in information_gaps:
            questions = "; ".join(
                str(q) for q in (gap.get("sample_questions") or [])[:2]
            )
            line = (
                f"<b>{_text(gap.get('topic', 'topic'))}</b> — "
                f"{_text(gap.get('status', 'gap'))} "
                f"(mentioned by {_text(gap.get('frequency', 0))} persona(s))"
            )
            if questions:
                line += f" · {_text(questions)}"
            story.append(Paragraph(line, body))

    for title, key in (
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
                    or (
                        f"{item['frequency']} persona(s)"
                        if "frequency" in item
                        else item.get("assessment")
                    )
                    or ""
                )
                story.append(Paragraph(f"<b>{_text(text)}</b> — {_text(detail)}", body))
            else:
                story.append(Paragraph(_text(item), body))

    optional = report.get("optional_analyses") or {}
    image_entries = optional.get("image_insights") or []
    if image_entries:
        story.append(Paragraph("Product image findings", heading))
        for item in image_entries:
            result = item.get("result") or {}
            meta = result.get("metadata") or {}
            source = meta.get("source") or "legacy/unknown"
            model_name = meta.get("model") or "unknown"
            story.append(
                Paragraph(
                    _text(
                        f"Analysis #{item.get('id')} · completed "
                        f"{item.get('completed_at')} · source {source} · "
                        f"model {model_name} · image revision "
                        f"{item.get('image_revision') or 'unknown'}"
                    ),
                    body,
                )
            )
            for dim_key, dim_label in _IMAGE_DIMENSIONS:
                finding = result.get(dim_key)
                if isinstance(finding, dict):
                    severity = finding.get("severity")
                    obs = finding.get("observation")
                    assessment = _text(finding.get("assessment", "unknown"))
                    summary = f"<b>{_text(dim_label)}:</b> {assessment}"
                    if severity:
                        summary += f" ({_text(severity)})"
                    if obs:
                        summary += f" — Observation: {_text(obs)}"
                    if finding.get("feedback"):
                        summary += f" · {_text(finding['feedback'])}"
                    story.append(Paragraph(summary, body))
            for suggestion in result.get("suggestions") or []:
                story.append(Paragraph(_text(f"• {suggestion}"), body))

    market_entries = optional.get("market_comparisons") or []
    if market_entries:
        story.append(Paragraph("Market comparisons", heading))
        for item in market_entries:
            result = item.get("result") or {}
            meta = result.get("metadata") or {}
            source = meta.get("source") or "legacy/unknown"
            data_status = result.get("data_status") or "unknown"
            story.append(
                Paragraph(
                    _text(
                        f"Analysis #{item.get('id')} · completed "
                        f"{item.get('completed_at')} · source {source} · "
                        f"status {data_status}"
                    ),
                    body,
                )
            )
            snapshot = item.get("input_snapshot") or {}
            for competitor in snapshot.get("competitors") or []:
                provenance_src = (
                    competitor.get("source_url")
                    or competitor.get("source_note")
                    or "source unknown"
                )
                price_part = (
                    f" · {competitor.get('currency') or ''} {competitor.get('price')}"
                    if competitor.get("price") is not None
                    else ""
                )
                offer_part = (
                    f" · offer: {competitor.get('offer')}"
                    if competitor.get("offer")
                    else ""
                )
                story.append(
                    Paragraph(
                        _text(
                            f"Seller-supplied observation: "
                            f"{competitor.get('competitor_name')} "
                            f"({competitor.get('product_name') or 'item'})"
                            f"{price_part}{offer_part} · "
                            f"{provenance_src} · "
                            f"observed {competitor.get('observed_at')}"
                        ),
                        body,
                    )
                )
            for label, field in (
                ("Feature comparison", "feature_comparison"),
                ("Offer comparison", "offer_comparison"),
            ):
                if result.get(field):
                    story.append(
                        Paragraph(
                            f"<b>{_text(label)}:</b> {_text(result[field])}", body
                        )
                    )
            for strength in result.get("competitive_strengths") or []:
                story.append(Paragraph(_text(f"Strength: {strength}"), body))
            for weakness in result.get("competitive_weaknesses") or []:
                story.append(Paragraph(_text(f"Gap: {weakness}"), body))
            for rec in result.get("marketing_recommendations") or []:
                story.append(Paragraph(_text(f"• {rec}"), body))
            for limitation in result.get("limitations") or []:
                story.append(Paragraph(_text(f"Limitation: {limitation}"), body))

    story += [
        Spacer(1, 8),
        Paragraph(
            _text(
                f"Method: {report.get('rules_version') or 'unknown'} · "
                f"Prompt: {report.get('prompt_version') or 'unknown'} · "
                f"Model: {report.get('model') or 'unknown'}"
            ),
            body,
        ),
        Paragraph(
            _text(
                f"Created: {report.get('created_at')} · "
                f"Completed: {report.get('completed_at') or 'incomplete'} · "
                f"Evaluations: {report.get('completed_count', 0)} completed / "
                f"{report.get('failed_count', 0)} failed"
            ),
            body,
        ),
    ]
    if has_bangla and not bangla_font:
        story.append(
            Paragraph(
                _text(
                    "Note: Bangla characters were present, but no Bangla TTF font "
                    "was installed on the PDF renderer host."
                ),
                body,
            )
        )
    document.build(story)
    return output.getvalue()
