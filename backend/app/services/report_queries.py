"""Seller-owned report history, immutable search, and comparison helpers."""

from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import select

from app.models import SimulationRun
from app.services.simulation_runs import TERMINAL, utc_time
from app.services.trust_scoring import DIMENSIONS


def owned_report(db, report_id: str, seller_id: int, *, lock: bool = False):
    query = select(SimulationRun).where(
        SimulationRun.id == report_id,
        SimulationRun.seller_id == seller_id,
    )
    if lock:
        query = query.with_for_update()
    run = db.scalar(query)
    if not run or run.status not in TERMINAL or not run.report:
        raise HTTPException(404, "Report not found")
    return run


def score_summary(run):
    reactions = [
        reaction
        for reaction in (run.report or {}).get("reactions", [])
        if reaction.get("status") == "complete"
        and isinstance(reaction.get("scores"), list)
        and len(reaction["scores"]) == len(DIMENSIONS)
    ]
    if not reactions:
        return None, {}
    dimensions = {
        name: round(
            sum(float(reaction["scores"][index]) for reaction in reactions)
            / len(reactions),
            1,
        )
        for index, name in enumerate(DIMENSIONS)
    }
    overall = round(sum(dimensions.values()) / len(dimensions), 1)
    return overall, dimensions


def report_summary(run):
    report = run.report or {}
    coverage = report.get("coverage", {})
    overall, dimensions = score_summary(run)
    return {
        "id": run.id,
        "title": report.get("title") or run.inputs["product"]["name"],
        "status": run.status,
        "mode": report.get("mode") or run.inputs.get("mode", "custom"),
        "persona_count": run.expected_personas,
        "completed": coverage.get("completed", 0),
        "failed": coverage.get("failed", 0),
        "overall_score": overall,
        "dimension_scores": dimensions,
        "fallback_count": report.get("fallbackCount", 0),
        "created_at": utc_time(run.created_at),
        "completed_at": utc_time(run.completed_at),
    }


def report_history(
    db,
    seller_id: int,
    *,
    query: str | None = None,
    status: str | None = None,
    mode: str | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    oldest_first: bool = False,
):
    statement = select(SimulationRun).where(
        SimulationRun.seller_id == seller_id,
        SimulationRun.status.in_(TERMINAL),
        SimulationRun.report.is_not(None),
    )
    if created_from:
        statement = statement.where(SimulationRun.created_at >= created_from)
    if created_to:
        statement = statement.where(SimulationRun.created_at <= created_to)
    order = (
        SimulationRun.created_at.asc()
        if oldest_first
        else SimulationRun.created_at.desc()
    )
    runs = list(db.scalars(statement.order_by(order, SimulationRun.id)))
    if status:
        runs = [run for run in runs if run.status == status]
    if mode:
        runs = [
            run
            for run in runs
            if ((run.report or {}).get("mode") or run.inputs.get("mode", "custom"))
            == mode
        ]
    if query:
        needle = query.casefold().strip()

        def matches(run):
            source = run.inputs
            values = (
                source.get("product", {}).get("name", ""),
                source.get("product", {}).get("category", ""),
                source.get("post", {}).get("headline", ""),
                source.get("post", {}).get("body", ""),
            )
            return any(needle in str(value).casefold() for value in values)

        runs = [run for run in runs if matches(run)]
    return runs


def _budget_bucket(persona: dict) -> str:
    raw = str(persona.get("budget") or "").casefold()
    if "high" in raw or "বেশি" in raw or "উচ্চ" in raw:
        return "High budget sensitivity"
    if "low" in raw or "কম" in raw:
        return "Low budget sensitivity"
    if "medium" in raw or "মাঝারি" in raw:
        return "Medium budget sensitivity"
    return "Unspecified budget sensitivity"


def _aggregate_segments(grouped: dict) -> list[dict]:
    return [
        {
            "segment": key,
            "persona_count": value["persona_count"],
            "dimension_scores": {
                dim: round(sum(value["scores"][i]) / len(value["scores"][i]), 1)
                for i, dim in enumerate(DIMENSIONS)
                if value["scores"][i]
            },
        }
        for key, value in sorted(grouped.items())
    ]


def _normalize_optional_analyses(inputs: dict, report: dict) -> dict:
    raw = inputs.get("optional_analyses") or report.get("optionalAnalyses") or {}
    if not isinstance(raw, dict):
        raw = {}
    return {
        "schema_version": raw.get("schema_version") or "1.0",
        "image_insights": list(raw.get("image_insights") or []),
        "market_comparisons": list(raw.get("market_comparisons") or []),
    }


def compare_reports(runs):
    summaries = [report_summary(run) for run in runs]
    if any(summary["overall_score"] is None for summary in summaries):
        raise HTTPException(409, "Both reports need completed buyer evaluations")
    dimensions = [
        {
            "dimension": dimension,
            "values": {
                summary["id"]: summary["dimension_scores"][dimension]
                for summary in summaries
            },
            "difference": round(
                summaries[1]["dimension_scores"][dimension]
                - summaries[0]["dimension_scores"][dimension],
                1,
            ),
        }
        for dimension in DIMENSIONS
    ]
    rules_versions = [run.rules_version for run in runs]
    prompt_versions = [(run.report or {}).get("promptVersion") for run in runs]
    completed_counts = [summary["completed"] for summary in summaries]
    notes = []
    if summaries[0]["persona_count"] != summaries[1]["persona_count"]:
        notes.append(
            f"Persona counts differ ({summaries[0]['persona_count']} vs "
            f"{summaries[1]['persona_count']}); compare means with caution."
        )
    if len(set(rules_versions)) > 1:
        notes.append(
            f"Scoring rules versions differ ({rules_versions[0]} vs "
            f"{rules_versions[1]})."
        )
    if len({v for v in prompt_versions if v}) > 1:
        notes.append("Evaluator prompt versions differ between the compared reports.")
    return {
        "reports": [
            {
                key: summary[key]
                for key in (
                    "id",
                    "title",
                    "persona_count",
                    "overall_score",
                    "created_at",
                )
            }
            for summary in summaries
        ],
        "dimensions": dimensions,
        "persona_count_difference": (
            summaries[1]["persona_count"] - summaries[0]["persona_count"]
        ),
        "overall_score_difference": round(
            summaries[1]["overall_score"] - summaries[0]["overall_score"], 1
        ),
        "simulation_label": "AI-simulated buyer perspectives; not actual customers",
        "score_definition": (
            "Arithmetic mean of completed persona scores (0-100); "
            "failed evaluations excluded"
        ),
        "rules_versions": rules_versions,
        "completed_counts": completed_counts,
        "prompt_versions": prompt_versions,
        "comparison_notes": notes,
    }


def advanced_analytics(run):
    """Deterministic analytics over the immutable report and input snapshots."""
    report = run.report or {}
    inputs = run.inputs or {}
    reactions = report.get("reactions", [])
    completed = [r for r in reactions if r.get("status") == "complete"]
    valid = [
        r
        for r in completed
        if isinstance(r.get("scores"), list) and len(r["scores"]) == len(DIMENSIONS)
    ]
    scores = [r["scores"] for r in valid]
    distributions = {}
    for index, dimension in enumerate(DIMENSIONS):
        values = sorted(
            float(s[index])
            for s in scores
            if isinstance(s, list) and len(s) == len(DIMENSIONS)
        )
        distributions[dimension] = {
            "count": len(values),
            "mean": round(sum(values) / len(values), 1) if values else None,
            "median": round(
                (values[(len(values) - 1) // 2] + values[len(values) // 2]) / 2, 1
            )
            if values
            else None,
            "min": values[0] if values else None,
            "max": values[-1] if values else None,
        }
    grouped = {}
    budget_grouped = {}
    profiles = inputs.get("personas", [])
    intent_index = DIMENSIONS.index("Purchase intent")
    intent_tiers = {"high": 0, "moderate": 0, "low": 0}
    for index, reaction in enumerate(reactions):
        if reaction.get("status") != "complete":
            continue
        persona = (
            reaction.get("persona")
            or reaction.get("profile")
            or (profiles[index] if index < len(profiles) else {})
        )
        category = (
            persona.get("category")
            or persona.get("behavior")
            or persona.get("role")
            or "Uncategorized"
        )
        budget_key = _budget_bucket(persona)
        for target, key in ((grouped, category), (budget_grouped, budget_key)):
            group = target.setdefault(
                key, {"persona_count": 0, "scores": [[] for _ in DIMENSIONS]}
            )
            group["persona_count"] += 1
            vals = reaction.get("scores")
            if isinstance(vals, list) and len(vals) == len(DIMENSIONS):
                for i, value in enumerate(vals):
                    group["scores"][i].append(float(value))
        vals = reaction.get("scores")
        if isinstance(vals, list) and len(vals) == len(DIMENSIONS):
            intent_val = float(vals[intent_index])
            if intent_val >= 76:
                intent_tiers["high"] += 1
            elif intent_val >= 60:
                intent_tiers["moderate"] += 1
            else:
                intent_tiers["low"] += 1
    segments = _aggregate_segments(grouped)
    budget_segments = _aggregate_segments(budget_grouped)
    raw_trust = report.get("trustSignals")
    trust_signals_map = raw_trust if isinstance(raw_trust, dict) else {}
    objections = report.get("objectionGroups") or []
    objection_by_topic = {
        group["topic"]: group
        for group in objections
        if isinstance(group, dict) and group.get("topic")
    }
    supplied_cues = sorted(
        k
        for k, v in trust_signals_map.items()
        if isinstance(v, dict) and v.get("supplied")
    )
    visible_cues = sorted(
        k
        for k, v in trust_signals_map.items()
        if isinstance(v, dict) and v.get("visible")
    )
    missing_cues = sorted(
        k
        for k, v in trust_signals_map.items()
        if isinstance(v, dict) and not v.get("supplied")
    )
    negative_cues = sorted(
        k
        for k, v in trust_signals_map.items()
        if isinstance(v, dict) and v.get("negative")
    )
    total_cues = len(trust_signals_map)
    trust_breakdown = {
        "distribution": distributions.get("Trust"),
        "supplied_cues": supplied_cues,
        "visible_cues": visible_cues,
        "missing_cues": missing_cues,
        "negative_cues": negative_cues,
        "visibility_rate": round(len(visible_cues) / total_cues, 2)
        if total_cues
        else None,
    }
    gaps = []
    for key, signal in sorted(trust_signals_map.items()):
        if not isinstance(signal, dict):
            continue
        is_missing = not signal.get("supplied")
        is_hidden = bool(signal.get("supplied")) and not signal.get("visible")
        is_negative = bool(signal.get("negative"))
        obj = objection_by_topic.get(key, {})
        freq = int(obj.get("frequency") or 0)
        if is_missing or is_hidden or is_negative or freq > 0:
            reason = (
                "missing_from_product_and_post"
                if is_missing
                else "negative_policy_stated"
                if is_negative
                else "missing_from_caption"
                if is_hidden
                else "raised_in_objections"
            )
            gaps.append(
                {
                    "topic": key,
                    "status": reason,
                    "frequency": freq,
                    "sample_questions": list(obj.get("questions") or [])[:3],
                }
            )
    gaps.sort(key=lambda item: (-item["frequency"], item["topic"]))
    top_blockers = [
        {
            "topic": group.get("topic"),
            "frequency": group.get("frequency", 0),
            "sample_questions": list(group.get("questions") or [])[:2],
        }
        for group in objections[:5]
        if isinstance(group, dict)
    ]
    purchase_intent_breakdown = {
        "distribution": distributions.get("Purchase intent"),
        "tiers": intent_tiers,
        "tier_definitions": (
            "high >= 76, moderate 60-75, low < 60 (AI-simulated scores)"
        ),
        "top_blockers": top_blockers,
    }
    optional = _normalize_optional_analyses(inputs, report)
    return {
        "schema_version": "1.0",
        "simulation_label": (
            "AI-simulated buyer perspectives; not actual customer statistics"
        ),
        "report_id": run.id,
        "title": report.get("title")
        or inputs.get("product", {}).get("name", "Buyora report"),
        "coverage": report.get("coverage", {}),
        "score_definition": (
            "0-100; arithmetic means over completed evaluations only; "
            "failed evaluations excluded"
        ),
        "rules_version": run.rules_version,
        "prompt_version": report.get("promptVersion"),
        "model": report.get("model") or run.model,
        "persona_count": run.expected_personas,
        "completed_count": len(completed),
        "failed_count": sum(r.get("status") == "failed" for r in reactions),
        "dimension_distributions": distributions,
        "segments": segments,
        "budget_segments": budget_segments,
        "trust_signals": trust_signals_map,
        "trust_breakdown": trust_breakdown,
        "purchase_intent": distributions.get("Purchase intent"),
        "purchase_intent_breakdown": purchase_intent_breakdown,
        "objection_groups": objections,
        "information_gaps": gaps,
        "recommendations": report.get("recommendations", []),
        "optional_analyses": optional,
        "created_at": utc_time(run.created_at),
        "completed_at": utc_time(run.completed_at),
        "product": inputs.get("product", {}),
        "post": inputs.get("post", {}),
        "reactions": [
            {
                "persona": (
                    r.get("persona") or (profiles[i] if i < len(profiles) else {})
                ),
                "scores": r.get("scores"),
                "comment": r.get("comment"),
                "objections": r.get("objections", []),
                "status": r.get("status"),
            }
            for i, r in enumerate(reactions)
        ],
        "reaction_total": len(reactions),
    }
