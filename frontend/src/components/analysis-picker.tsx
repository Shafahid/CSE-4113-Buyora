"use client";
import { useCallback } from "react";
import Link from "next/link";
import type { Draft, Product } from "@/lib/demo-data";
import { api } from "@/lib/api";
import { useRemote } from "@/lib/use-remote";
import { analysisIds } from "@/lib/analysis-selection";
import { FeatureError } from "./analysis-ui";

export function AnalysisPicker({ product, draft, onChange }: { product: Product; draft: Draft; onChange: (value: Draft["analysisSelection"]) => void }) {
  const imagesKey = (product.images ?? []).map((image) => image.id).join(",");
  const load = useCallback(async (signal: AbortSignal) => {
    const [markets, ...photos] = await Promise.allSettled([
      api.markets(product.id, signal),
      ...imagesKey.split(",").filter(Boolean).map((id) => api.imageAnalyses(product.id, id, signal)),
    ]);
    return { markets: markets.status === "fulfilled" ? markets.value.items.filter((item) => item.status === "completed") : [],
      images: photos.flatMap((result) => result.status === "fulfilled" ? result.value.items.filter((item) => item.status === "completed" && "is_current_image" in item && item.is_current_image !== false) : []),
      unavailable: [markets, ...photos].some((result) => result.status === "rejected") };
  }, [product.id, imagesKey]);
  const remote = useRemote(`${product.id}/${imagesKey}`, load);
  const selected = analysisIds(draft);
  function toggle(kind: "imageIds" | "marketIds", id: number, checked: boolean) {
    const values = { productId: product.id, imageIds: selected.image_analysis_ids, marketIds: selected.market_analysis_ids };
    onChange({ ...values, [kind]: checked ? [...values[kind], id] : values[kind].filter((value) => value !== id) });
  }
  return <details className="feature-section"><summary>Attach optional image and market findings ({selected.image_analysis_ids.length + selected.market_analysis_ids.length} selected)</summary>
    <p>Selected completed findings are saved with this simulation and its PDF. You can run without them.</p>
    {remote.loading && <p role="status">Loading available analyses…</p>}<FeatureError message={remote.error} retry={remote.refresh} />
    {remote.data?.unavailable && <p className="feature-warning">Some optional findings could not load. You can continue without them or refresh the list.</p>}
    {remote.data && (selected.image_analysis_ids.some((id) => !remote.data!.images.some((item) => item.id === id)) || selected.market_analysis_ids.some((id) => !remote.data!.markets.some((item) => item.id === id))) && <p className="feature-warning">Some selected findings are no longer in the current list. They may belong to an older photo. Clear the attachments below to run without them, or review your saved analyses.</p>}
    <button className="text-link" type="button" onClick={remote.refresh}>Refresh available findings</button>
    {remote.data && <div className="feature-grid"><fieldset><legend>Photo analyses (up to 10)</legend>{remote.data.images.map((item) => <label className="analysis-checkbox" key={item.id}><input type="checkbox" checked={selected.image_analysis_ids.includes(item.id)} disabled={!selected.image_analysis_ids.includes(item.id) && selected.image_analysis_ids.length >= 10} onChange={(e) => toggle("imageIds", item.id, e.target.checked)} />Analysis {item.id} — {new Date(item.created_at).toLocaleString()}</label>)}{!remote.data.images.length && <p>No completed current-photo findings. <Link href="/products">Manage product photos</Link>.</p>}</fieldset>
      <fieldset><legend>Market analyses (up to 5)</legend>{remote.data.markets.map((item) => <label className="analysis-checkbox" key={item.id}><input type="checkbox" checked={selected.market_analysis_ids.includes(item.id)} disabled={!selected.market_analysis_ids.includes(item.id) && selected.market_analysis_ids.length >= 5} onChange={(e) => toggle("marketIds", item.id, e.target.checked)} />Analysis {item.id} — {new Date(item.created_at).toLocaleString()}</label>)}{!remote.data.markets.length && <p>No completed market findings. <Link href="/market">Add competitor insights</Link>.</p>}</fieldset></div>}
    {(selected.image_analysis_ids.length > 0 || selected.market_analysis_ids.length > 0) && <button type="button" className="text-link" onClick={() => onChange(undefined)}>Clear all attachments</button>}
  </details>;
}
