"use client";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useDemo } from "@/lib/store";
import type { ApiSchemas } from "@/lib/api-schema";
import { api } from "@/lib/api";
import { featureError, hasProcessing, isProcessing, useRemote } from "@/lib/use-remote";
import { Badge, ButtonLink, EmptyState, Field, Modal, Notice, PageHeading } from "./ui";
import { FeatureError, Metadata, Source, TextList } from "./analysis-ui";

type Evidence = ApiSchemas["EvidenceResponse"];
const label = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value).replaceAll("_", " ") : "Not recorded";
export function MarketFinding({ result }: { result: ApiSchemas["MarketResult"] }) {
  return <><Metadata value={result.metadata} />
    {result.data_status === "insufficient_data" && <p className="feature-warning">There is not enough current, comparable evidence to draw market conclusions.</p>}
    <h3>AI interpretation — review against your sources</h3><p>{result.feature_comparison}</p><p>{result.offer_comparison}</p>
    <div className="feature-grid"><TextList title="Potential strengths" items={result.competitive_strengths} /><TextList title="Potential gaps" items={result.competitive_weaknesses} /></div>
    <TextList title="Suggestions" items={result.marketing_recommendations} /><TextList title="Limitations" items={result.limitations} />
  </>;
}
export function MarketSnapshot({ analysis }: { analysis: ApiSchemas["MarketResponse"] }) {
  return <div className="analysis-result"><p><Badge>{analysis.status}</Badge> {new Date(analysis.created_at).toLocaleString()}</p>
    <p className="muted">{analysis.evidence_notice || "Competitor information is seller-provided and not independently verified."}</p>
    {isProcessing(analysis) && <p role="status">Market analysis is {analysis.status}. Your core simulation remains available.</p>}
    {analysis.status === "failed" && <FeatureError message={analysis.error_message || "Market analysis failed. Select evidence and try again."} />}
    <div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Saved evidence used for this analysis; prices are not automatically comparable.</caption><thead><tr><th>Competitor</th><th>Observed price / offer</th><th>Source and date</th><th>Comparability</th></tr></thead><tbody>{(analysis.input_snapshot.competitors ?? []).map((item) => {
      const observation = analysis.price_observations.find((value) => value.evidence_id === item.id);
      return <tr key={item.id}><th scope="row">{item.competitor_name}<br /><small>{item.product_name}</small></th><td>{item.price !== null ? `${item.currency} ${item.price}` : "Price not supplied"}<p>{item.offer || "No offer recorded"}</p></td><td>{item.observed_at}<Source url={item.source_url} note={item.source_note} /></td><td>{label(observation?.comparison)}<p>{label(observation?.comparison_basis)}</p>{Array.isArray(observation?.limitations) && <ul>{observation.limitations.map((value, index) => <li key={index}>{label(value)}</li>)}</ul>}</td></tr>;
    })}</tbody></table></div>
    {analysis.analysis_result ? <MarketFinding result={analysis.analysis_result} /> : <Metadata value={analysis.processing_metadata} />}
  </div>;
}
function EvidenceEditor({ productId, value, onClose, onSaved }: { productId: string; value?: Evidence; onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const lock = useRef(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return;
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const price = text("price");
    lock.current = true; setBusy(true); setError("");
    try {
      await api.saveEvidence({ product_id: Number(productId), competitor_name: text("competitor_name"), product_name: text("product_name"), category: text("category") || null,
        competitor_description: text("competitor_description") || null, price: price || null, currency: price ? text("currency") : null, offer: text("offer") || null,
        platform: text("platform") || null, observed_at: text("observed_at"), source_url: text("source_url") || null, source_note: text("source_note") || null, notes: text("notes") || null }, value?.id);
      onSaved();
    } catch (error) { setError(featureError(error)); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={value ? "Edit competitor evidence" : "Add competitor evidence"} wide onClose={() => { if (!busy) onClose(); }}><form onSubmit={save}><fieldset disabled={busy} className="feature-fieldset"><div className="form-grid">
    <Field label="Competitor name"><input name="competitor_name" required maxLength={200} defaultValue={value?.competitor_name} /></Field>
    <Field label="Competitor product"><input name="product_name" required maxLength={200} defaultValue={value?.product_name} /></Field>
    <Field label="Category"><input name="category" maxLength={200} defaultValue={value?.category ?? ""} /></Field>
    <Field label="Platform"><select name="platform" defaultValue={value?.platform ?? "facebook"}>{["facebook", "instagram", "tiktok", "whatsapp", "website", "other"].map((platform) => <option key={platform}>{platform}</option>)}</select></Field>
    <Field label="Observed price"><input name="price" type="number" min="0" step=".01" max="9999999999.99" defaultValue={value?.price ?? ""} /></Field>
    <Field label="Currency"><input name="currency" maxLength={3} minLength={3} pattern="[A-Z]{3}" defaultValue={value?.currency ?? "BDT"} /></Field>
    <Field label="Observed on"><input name="observed_at" type="date" required max={new Date().toISOString().slice(0, 10)} defaultValue={value?.observed_at ?? new Date().toISOString().slice(0, 10)} /></Field>
    <Field label="Offer / terms"><input name="offer" maxLength={1000} defaultValue={value?.offer ?? ""} /></Field>
    <Field label="Description / unit / pack size" className="span-2"><textarea name="competitor_description" rows={2} maxLength={5000} defaultValue={value?.competitor_description ?? ""} /></Field>
    <Field label="Source URL" className="span-2"><input name="source_url" type="url" maxLength={2000} defaultValue={value?.source_url ?? ""} placeholder="https://…" /></Field>
    <Field label="Source note" className="span-2" hint="Describe where you observed this information. Missing sources are labeled unknown."><textarea name="source_note" rows={2} maxLength={2000} defaultValue={value?.source_note ?? ""} /></Field>
    <Field label="Seller notes" className="span-2"><textarea name="notes" rows={2} maxLength={5000} defaultValue={value?.notes ?? ""} /></Field>
  </div><FeatureError message={error} /><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" type="submit">{busy ? "Saving…" : "Save evidence"}</button></div></fieldset></form></Modal>;
}
function ProductMarket({ productId }: { productId: string }) {
  const [offset, setOffset] = useState(0); const [query, setQuery] = useState(""); const [filter, setFilter] = useState("");
  const load = useCallback((signal: AbortSignal) => api.evidence(productId, offset, filter, signal), [productId, offset, filter]);
  const evidence = useRemote(`${productId}/${offset}/${filter}`, load);
  const loadMarkets = useCallback((signal: AbortSignal) => api.markets(productId, signal), [productId]);
  const markets = useRemote(productId, loadMarkets, hasProcessing);
  const [editor, setEditor] = useState<Evidence | "new" | null>(null); const [deleting, setDeleting] = useState<Evidence | null>(null);
  const [selected, setSelected] = useState<number[]>([]); const [language, setLanguage] = useState<"en" | "bn">("en");
  const [analysisId, setAnalysisId] = useState<number | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const lock = useRef(false);
  const analysis = markets.data?.items.find((item) => item.id === analysisId) ?? markets.data?.items[0];
  async function action(work: () => Promise<unknown>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError("");
    try { await work(); } catch (error) { setError(featureError(error)); } finally { lock.current = false; setBusy(false); }
  }
  return <>
    <Notice>Enter competitor observations from sources you can use. Always review dates, pack sizes and offer terms before comparing prices.</Notice>
    <div className="feature-toolbar"><form className="feature-toolbar" onSubmit={(e) => { e.preventDefault(); setOffset(0); setFilter(query.trim()); }}><Field label="Search competitors"><input maxLength={200} value={query} onChange={(e) => setQuery(e.target.value)} /></Field><button className="button secondary" type="submit">Search</button></form><button className="button primary" onClick={() => setEditor("new")}>Add evidence</button></div>
    <FeatureError message={error} /><FeatureError message={evidence.error} retry={evidence.refresh} />
    {evidence.loading && <p role="status">Loading competitor evidence…</p>}
    {evidence.data && <><div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Select up to 20 observations for market analysis. Selected: {selected.length}.</caption><thead><tr><th>Select</th><th>Competitor</th><th>Price / offer</th><th>Source / observed on</th><th>Actions</th></tr></thead><tbody>{evidence.data.items.map((item) => <tr key={item.id}>
      <td><input type="checkbox" aria-label={`Use ${item.competitor_name} in analysis`} checked={selected.includes(item.id)} disabled={!selected.includes(item.id) && selected.length >= 20} onChange={(e) => setSelected((ids) => e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} /></td>
      <th scope="row">{item.competitor_name}<br /><small>{item.product_name}</small></th><td>{item.price !== null ? `${item.currency} ${item.price}` : "Price not supplied"}<p>{item.offer || "No offer recorded"}</p></td><td>{item.observed_at}<Source url={item.source_url} note={item.source_note} /></td>
      <td><button className="text-link" onClick={() => setEditor(item)}>Edit</button> <button className="text-link danger-text" disabled={busy} onClick={() => setDeleting(item)}>Delete</button></td>
    </tr>)}</tbody></table></div>{!evidence.data.items.length && <p>No competitor evidence found. Add an observation with its source and date.</p>}
      <div className="feature-pagination"><button className="button secondary" disabled={offset === 0 || evidence.loading} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</button><span>{evidence.data.total} records · Page {Math.floor(offset / 20) + 1}</span><button className="button secondary" disabled={offset + 20 >= evidence.data.total || evidence.loading} onClick={() => setOffset(offset + 20)}>Next</button></div></>}
    <section className="panel feature-section"><h2>Market insights</h2><div className="feature-toolbar"><Field label="Analysis language"><select value={language} onChange={(e) => setLanguage(e.target.value as "en" | "bn")}><option value="en">English</option><option value="bn">বাংলা</option></select></Field>
      <button className="button primary" disabled={busy || !selected.length || markets.data?.items.some(isProcessing)} onClick={() => void action(async () => { await api.analyzeMarket(productId, selected, language); setAnalysisId(null); markets.refresh(); })}>{busy ? "Saving…" : "Analyze selected evidence"}</button><button className="button secondary" onClick={markets.refresh}>Refresh insights</button></div>
      <FeatureError message={markets.error} retry={markets.refresh} />{markets.loading && <p role="status">Loading saved market insights…</p>}
      {!!markets.data?.items.length && <Field label="Saved market analysis"><select value={analysis?.id} onChange={(e) => setAnalysisId(Number(e.target.value))}>{markets.data.items.map((item) => <option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString()} — {item.status}</option>)}</select></Field>}
      {analysis ? <MarketSnapshot analysis={analysis} /> : !markets.loading && <p>No saved market analysis yet. Select competitor evidence above to begin.</p>}
    </section>
    {editor && <EvidenceEditor productId={productId} value={editor === "new" ? undefined : editor} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); evidence.refresh(); }} />}
    {deleting && <Modal title="Delete this observation?" onClose={() => { if (!busy) setDeleting(null); }}><p>Remove the observation for {deleting.competitor_name}? Saved reports retain their original evidence snapshots.</p><FeatureError message={error} /><div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(null)}>Keep observation</button><button className="button danger" disabled={busy} onClick={() => void action(async () => { await api.deleteEvidence(deleting.id); setSelected((ids) => ids.filter((id) => id !== deleting.id)); setDeleting(null); evidence.refresh(); })}>{busy ? "Deleting…" : "Delete observation"}</button></div></Modal>}
  </>;
}
export function Market() {
  const { products } = useDemo(); const [selected, setSelected] = useState("");
  const product = products.find((item) => item.id === selected) ?? products.find((item) => !item.archived) ?? products[0];
  return <><PageHeading eyebrow="Competitor insights" title="Understand the offers around you." description="Keep competitor observations and explore grounded market insights." />
    {!product ? <EmptyState title="Add a product first" description="Market insights compare competitor evidence against a saved product."><ButtonLink href="/products">Add product</ButtonLink></EmptyState> : <><Field label="Product"><select value={product.id} onChange={(e) => setSelected(e.target.value)}>{products.map((item) => <option key={item.id} value={item.id}>{item.name}{item.archived ? " (archived)" : ""}</option>)}</select></Field><ProductMarket key={product.id} productId={product.id} /></>}
  </>;
}
