"use client";
import { useCallback, useRef, useState } from "react";
import type { Product } from "@/lib/demo-data";
import type { ApiSchemas } from "@/lib/api-schema";
import { api } from "@/lib/api";
import { featureError, hasProcessing, isProcessing, useRemote } from "@/lib/use-remote";
import { Badge, Field } from "./ui";
import { FeatureError, Metadata, TextList } from "./analysis-ui";

const dimensions = [["clarity", "Clarity"], ["lighting", "Lighting"], ["composition", "Framing"], ["background", "Background"], ["text_readability", "Text readability"], ["product_consistency", "Description consistency"]] as const;
export function ImageFinding({ result }: { result: ApiSchemas["ImageAnalysisResult"] }) {
  return <><Metadata value={result.metadata} /><dl className="image-findings">{dimensions.map(([key, label]) => {
    const finding = result[key];
    return <div key={key}><dt>{label} <Badge>{finding.assessment.replaceAll("_", " ")}</Badge></dt><dd>
      <p><strong>Observation:</strong> {finding.observation || "No separate observation recorded."}</p>
      <p><strong>AI advice:</strong> {finding.feedback || "No advice recorded."}</p><small>Severity: {finding.severity || "Not recorded"}</small>
    </dd></div>;
  })}</dl><TextList title="Presentation suggestions" items={result.suggestions} /></>;
}
function PhotoAnalysis({ productId, imageId }: { productId: string; imageId: string }) {
  const load = useCallback((signal: AbortSignal) => api.imageAnalyses(productId, imageId, signal), [productId, imageId]);
  const remote = useRemote(`${productId}/${imageId}`, load, hasProcessing);
  const [language, setLanguage] = useState<"en" | "bn">("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const latest = remote.data?.items[0];
  const [selected, setSelected] = useState<number | null>(null);
  const analysis = remote.data?.items.find((item) => item.id === selected) ?? latest;
  async function analyze() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await api.analyzeImage(productId, imageId, language); setSelected(null); remote.refresh(); }
    catch (error) { setError(featureError(error)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="feature-section" aria-label="Photo analysis">
    <div className="feature-toolbar"><Field label="Feedback language"><select value={language} onChange={(e) => setLanguage(e.target.value as "en" | "bn")}><option value="en">English</option><option value="bn">বাংলা</option></select></Field>
      <button type="button" className="button primary" disabled={busy || remote.loading || remote.data?.items.some(isProcessing)} onClick={() => void analyze()}>{busy ? "Requesting…" : "Analyze photo"}</button>
      <button type="button" className="button secondary" disabled={remote.loading} onClick={remote.refresh}>Refresh results</button>
    </div>
    <p className="muted">Feedback covers visible presentation. A photo cannot establish authenticity, actual product quality or future sales.</p>
    <FeatureError message={error} /><FeatureError message={remote.error} retry={remote.refresh} />
    {remote.loading && <p role="status">Loading saved photo insights…</p>}
    {!remote.loading && !analysis && !remote.error && <p>No analysis yet. Request feedback for this photo when you’re ready.</p>}
    {remote.data && remote.data.items.length > 1 && <Field label="Saved analysis"><select value={analysis?.id} onChange={(e) => setSelected(Number(e.target.value))}>{remote.data.items.map((item) => <option value={item.id} key={item.id}>{new Date(item.created_at).toLocaleString()} — {item.status}{item.is_current_image === false ? " (previous photo)" : ""}</option>)}</select></Field>}
    {analysis && <div className="analysis-result" aria-live="polite">
      <p><Badge>{analysis.status}</Badge> {new Date(analysis.created_at).toLocaleString()}</p>
      {analysis.is_current_image === false && <p className="feature-warning">These findings belong to a previous version of this photo. Analyze the current photo for updated advice.</p>}
      {isProcessing(analysis) && <p role="status">Your analysis is {analysis.status}. Results will appear here. You can continue working.</p>}
      {analysis.status === "failed" && <FeatureError message={analysis.error_message || "Photo analysis failed. You can request a new analysis."} />}
      {analysis.analysis_result ? <ImageFinding result={analysis.analysis_result} /> : <Metadata value={analysis.processing_metadata} />}
    </div>}
  </section>;
}
export function ImageInsights({ product }: { product: Product }) {
  const [selected, setSelected] = useState("");
  const images = product.images ?? [];
  const imageId = images.find((image) => image.id === selected)?.id ?? images[0]?.id;
  return <section className="feature-section"><h3>Photo insights</h3>
    {!imageId ? <p>Add and save a product photo to request presentation feedback.</p> : <>
      {images.length > 1 && <Field label="Photo to analyze"><select value={imageId} onChange={(e) => setSelected(e.target.value)}>{images.map((image, index) => <option key={image.id} value={image.id}>Photo {index + 1}</option>)}</select></Field>}
      <PhotoAnalysis key={imageId} productId={product.id} imageId={imageId} />
    </>}
  </section>;
}
