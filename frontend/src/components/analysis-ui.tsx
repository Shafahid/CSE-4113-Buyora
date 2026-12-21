"use client";
import type { ApiSchemas } from "@/lib/api-schema";
import { Badge } from "./ui";

export function FeatureError({ message, retry }: { message: string; retry?: () => void }) {
  if (!message) return null;
  return <div className="feature-error" role="alert"><p>{message}</p>{retry && <button type="button" className="button secondary small-button" onClick={retry}>Try again</button>}</div>;
}
export function Metadata({ value }: { value?: ApiSchemas["AIMetadata"] | null }) {
  return <div className="analysis-provenance"><Badge>{value?.source === "ai" ? "AI interpretation" : value?.source === "fallback" ? "Rule-based fallback" : value?.source === "unavailable" ? "Analysis unavailable" : "Source not recorded"}</Badge>
    {value && <><small>{value.model || "Model not recorded"} · Prompt {value.prompt_version} · {new Date(value.evaluated_at).toLocaleString()}</small>{value.warnings?.map((warning, i) => <p key={i}>{warning}</p>)}</>}
  </div>;
}
export function TextList({ title, items }: { title: string; items: string[] }) {
  return items.length > 0 ? <section className="insight-list"><h3>{title}</h3><ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul></section> : null;
}
export function Source({ url, note }: { url?: string | null; note?: string | null }) {
  const safe = url && /^https?:\/\//i.test(url);
  return <div className="evidence-source">{safe && <a href={url} target="_blank" rel="noopener noreferrer">View source</a>}{note && <p>{note}</p>}{!safe && !note && <span>Source unknown</span>}</div>;
}
