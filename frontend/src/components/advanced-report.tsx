"use client";
import { useCallback, useRef, useState } from "react";
import type { ApiSchemas } from "@/lib/api-schema";
import { api } from "@/lib/api";
import { featureError, useRemote } from "@/lib/use-remote";
import { downloadBlob, number, record, records, score, strings, text, words } from "@/lib/analytics-view";
import { Badge, ButtonLink, Notice } from "./ui";
import { FeatureError, Source, TextList } from "./analysis-ui";
import { ImageFinding } from "./image-insights";
import { MarketFinding } from "./market";

export function ReportPdfDownload({ id }: { id: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const lock = useRef(false);
  async function save() {
    if (lock.current) return; lock.current = true; setBusy(true); setError("");
    try { const result = await api.pdf(id); downloadBlob(result.blob, result.filename); }
    catch (error) { setError(featureError(error)); } finally { lock.current = false; setBusy(false); }
  }
  return <div><button className="button secondary" disabled={busy} onClick={() => void save()}>{busy ? "Preparing PDF…" : "Download PDF"}</button><FeatureError message={error} /></div>;
}
function SegmentTable({ title, rows }: { title: string; rows: Record<string, unknown>[] }) {
  return <section className="panel feature-section"><h2>{title}</h2>{rows.length ? <div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Means over completed evaluations in each group. These describe simulated personas.</caption><thead><tr><th>Segment</th><th>Personas</th><th>Trust</th><th>Purchase intent</th></tr></thead><tbody>{rows.map((row, i) => <tr key={i}><th scope="row">{text(row.segment)}</th><td>{text(row.persona_count)}</td><td>{score(record(row.dimension_scores).Trust)}</td><td>{score(record(row.dimension_scores)["Purchase intent"])}</td></tr>)}</tbody></table></div> : <p>No completed personas available for segmentation.</p>}</section>;
}
function GroupedAdvice({ title, rows }: { title: string; rows: Record<string, unknown>[] }) {
  return <section className="panel feature-section"><h2>{title}</h2>{rows.length ? rows.map((row, i) => <div className="analysis-result" key={i}><h3>{words(row.title || row.topic)}</h3><p>{text(row.detail, "")}</p><p className="muted">{number(row.frequency)} simulated perspective(s){row.priority ? ` · ${text(row.priority)}` : ""}{row.status ? ` · ${words(row.status)}` : ""}</p><TextList title="Questions" items={strings(row.questions || row.sample_questions)} /><TextList title="Supporting evidence" items={strings(row.evidence)} /></div>) : <p>No recurring findings recorded.</p>}</section>;
}
function OptionalFindings({ value, postId }: { value: Record<string, unknown>; postId?: string }) {
  const images = records(value.image_insights); const markets = records(value.market_comparisons);
  return <section className="panel feature-section"><h2>Saved image and market findings</h2><p>These are snapshots attached when the simulation started. Later edits to products or competitor records do not change them.</p>
    {!images.length && !markets.length && <p>No optional analyses were attached to this report.</p>}
    {images.map((item, i) => { const result = record(item.result); const valid = ["clarity", "lighting", "composition", "background", "text_readability", "product_consistency"].every((key) => (typeof record(result[key]).feedback === "string" || record(result[key]).feedback === null) && typeof record(result[key]).assessment === "string") && Array.isArray(result.suggestions);
      return <details className="analysis-result" key={i}><summary>Photo analysis {text(item.id)} — {text(item.completed_at)}</summary>{valid ? <ImageFinding result={result as ApiSchemas["ImageAnalysisResult"]} /> : <p>This older analysis has no supported presentation details.</p>}</details>;
    })}
    {markets.map((item, i) => { const result = record(item.result); const valid = typeof result.feature_comparison === "string" && ["competitive_strengths", "competitive_weaknesses", "marketing_recommendations", "limitations"].every((key) => Array.isArray(result[key]));
      return <details className="analysis-result" key={i}><summary>Market analysis {text(item.id)} — {text(item.completed_at)}</summary>{valid ? <MarketFinding result={result as ApiSchemas["MarketResult"]} /> : <p>This older analysis has no supported interpretation details.</p>}
        <h3>Saved sources</h3>{records(record(item.input_snapshot).competitors).map((evidence, index) => <div className="analysis-result" key={index}><strong>{text(evidence.competitor_name)}</strong><p>{text(evidence.observed_at)} · {text(evidence.currency, "")} {text(evidence.price, "Price not supplied")}</p><Source url={typeof evidence.source_url === "string" ? evidence.source_url : null} note={typeof evidence.source_note === "string" ? evidence.source_note : null} /></div>)}
      </details>;
    })}
    <div className="feature-toolbar"><ButtonLink href="/market" secondary>Manage competitor insights</ButtonLink>{postId && <ButtonLink href={`/platforms?post=${encodeURIComponent(postId)}`} secondary>Explore platform variants</ButtonLink>}</div>
    <p className="muted">Platform variants are saved separately from this report. Review their source post version before using them.</p>
  </section>;
}
export function AdvancedReport({ id, postId, version }: { id: string; postId?: string; version?: string }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => api.analytics(id, offset, signal), [id, offset]);
  const remote = useRemote(`${id}/${offset}/${version ?? ""}`, load);
  const data = remote.data;
  const tiers = record(data?.purchase_intent_breakdown.tiers);
  return <section className="feature-section" aria-label="Advanced analytics"><div className="feature-heading"><h2>Advanced analytics</h2><button className="button secondary" disabled={remote.loading} onClick={remote.refresh}>Refresh analytics</button></div>
    <FeatureError message={remote.error} retry={remote.refresh} />{remote.loading && <p role="status">Loading saved analytics…</p>}
    {data && <><Notice>{data.simulation_label}<br />{data.score_definition}</Notice><div className="feature-grid"><div className="analysis-stat"><strong>{data.completed_count} / {data.persona_count}</strong><span>Completed perspectives · {data.failed_count} failed, excluded from scores</span></div><div className="analysis-stat"><strong>{data.rules_version}</strong><span>{data.model || "Model not recorded"} · {data.prompt_version || "Prompt not recorded"}</span><small>{new Date(data.completed_at || data.created_at).toLocaleString()}</small></div></div>
      <section className="panel feature-section"><h2>Score distributions</h2><div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Scores from 0 to 100. Bars show the mean; all values are available as table text.</caption><thead><tr><th>Dimension</th><th>Count</th><th>Mean</th><th>Median</th><th>Range</th></tr></thead><tbody>{Object.entries(data.dimension_distributions).map(([dimension, distribution]) => <tr key={dimension}><th scope="row">{dimension}</th><td>{distribution.count}</td><td>{score(distribution.mean)}<div className="score-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, distribution.mean ?? 0))}%` }} /></div></td><td>{score(distribution.median)}</td><td>{score(distribution.min)} – {score(distribution.max)}</td></tr>)}</tbody></table></div>{!data.completed_count && <p>No completed evaluations are available. Scores are unavailable.</p>}</section>
      <div className="feature-grid"><SegmentTable title="Persona segments" rows={data.segments} /><SegmentTable title="Budget sensitivity" rows={data.budget_segments} /></div>
      <section className="panel feature-section"><h2>Trust and purchase intent</h2><p>{text(data.purchase_intent_breakdown.tier_definitions, "Purchase intent uses simulated score tiers.")}</p><div className="feature-grid"><div><h3>Simulated purchase intent</h3><dl className="details-list">{["high", "moderate", "low"].map((tier) => <div key={tier}><dt>{words(tier)}</dt><dd>{number(tiers[tier])} perspective(s)</dd></div>)}</dl><TextList title="Missing trust cues" items={strings(data.trust_breakdown.missing_cues).map(words)} /><TextList title="Negative trust cues" items={strings(data.trust_breakdown.negative_cues).map(words)} /></div><div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Trust cues in the saved product and post</caption><thead><tr><th>Cue</th><th>Supplied / visible</th><th>Evidence</th></tr></thead><tbody>{Object.entries(data.trust_signals).map(([cue, signal]) => <tr key={cue}><th scope="row">{words(cue)}</th><td>{signal.supplied ? "Supplied" : "Missing"} / {signal.visible ? "Visible" : "Not visible"}{signal.negative === true && <Badge>Negative cue</Badge>}</td><td>{strings(signal.evidence).join("; ") || "No evidence recorded"}</td></tr>)}</tbody></table></div></div></section>
      <div className="feature-grid"><GroupedAdvice title="Recurring objections" rows={data.objection_groups} /><GroupedAdvice title="Information gaps" rows={data.information_gaps} /></div><GroupedAdvice title="Evidence-backed recommendations" rows={data.recommendations} />
      <OptionalFindings value={data.optional_analyses} postId={postId} />
      <section className="panel feature-section"><h2>Persona results</h2><div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Saved simulated reactions, including failures</caption><thead><tr><th>Persona</th><th>Status</th><th>Comment / concern</th></tr></thead><tbody>{data.reactions.map((reaction, index) => <tr key={index}><th scope="row">{text(record(reaction.persona).name)}<br /><small>{text(record(reaction.persona).role, "")}</small></th><td>{text(reaction.status)}</td><td>{text(reaction.comment, "No completed response")}<p>{strings(reaction.objections).join("; ")}</p></td></tr>)}</tbody></table></div><div className="feature-pagination"><button className="button secondary" disabled={offset === 0 || remote.loading} onClick={() => setOffset(Math.max(0, offset - 10))}>Previous personas</button><span>Page {Math.floor(offset / 10) + 1} · {number(data.reaction_pagination.total)} perspectives</span><button className="button secondary" disabled={offset + 10 >= number(data.reaction_pagination.total) || remote.loading} onClick={() => setOffset(offset + 10)}>Next personas</button></div></section>
    </>}
  </section>;
}
