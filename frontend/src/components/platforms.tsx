"use client";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { Post } from "@/lib/demo-data";
import type { ApiSchemas } from "@/lib/api-schema";
import { useDemo } from "@/lib/store";
import { api } from "@/lib/api";
import { featureError, hasProcessing, isProcessing, useRemote } from "@/lib/use-remote";
import { Badge, ButtonLink, EmptyState, Field, Modal, Notice, PageHeading } from "./ui";
import { FeatureError, Metadata } from "./analysis-ui";

type Content = ApiSchemas["VariantContent"];
type Variant = ApiSchemas["VariantResponse"];
type Platform = ApiSchemas["VariantCreate"]["platform"];
const platforms: { id: Platform; name: string; guidance: string }[] = [
  { id: "facebook", name: "Facebook", guidance: "Start a conversation, explain the offer and give buyers a clear next step." },
  { id: "instagram", name: "Instagram", guidance: "Use a concise hook, visual context and relevant hashtags." },
  { id: "tiktok", name: "TikTok", guidance: "Lead with a short video hook, then show the product and a simple call to action." },
  { id: "whatsapp", name: "WhatsApp", guidance: "Keep the message direct, easy to scan and suitable for a personal conversation." },
];
export function variantText(content: Content) {
  return [content.headline, content.body, content.offer, content.call_to_action, content.hashtags?.join(" ")].filter(Boolean).join("\n\n");
}
function VariantEditor({ content, onClose, save }: { content: Content; onClose: () => void; save: (content: Content) => Promise<void> }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const lock = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return;
    const data = new FormData(event.currentTarget); const text = (name: string) => String(data.get(name) ?? "").trim();
    const hashtags = text("hashtags").split(/\s+/).filter(Boolean);
    if (hashtags.length > 50) { setError("Use up to 50 hashtags."); return; }
    lock.current = true; setBusy(true); setError("");
    try { await save({ headline: text("headline"), body: text("body"), offer: text("offer") || null, call_to_action: text("call_to_action") || null, hashtags }); }
    catch (error) { setError(featureError(error)); } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title="Save a content variant" wide onClose={() => { if (!busy) onClose(); }}><p>This saves a separate variant. The original post stays in its version history.</p><form onSubmit={submit}><fieldset disabled={busy} className="feature-fieldset"><div className="form-grid">
    <Field label="Headline" className="span-2"><input name="headline" required maxLength={500} defaultValue={content.headline} /></Field>
    <Field label="Caption" className="span-2"><textarea name="body" rows={7} required maxLength={10000} defaultValue={content.body} /></Field>
    <Field label="Offer"><input name="offer" maxLength={2000} defaultValue={content.offer ?? ""} /></Field>
    <Field label="Call to action"><input name="call_to_action" maxLength={1000} defaultValue={content.call_to_action ?? ""} /></Field>
    <Field label="Hashtags" className="span-2" hint="Separate hashtags with spaces."><textarea name="hashtags" rows={2} defaultValue={content.hashtags?.join(" ")} /></Field>
  </div><FeatureError message={error} /><div className="modal-actions"><button className="button secondary" type="button" onClick={onClose}>Cancel</button><button className="button primary" type="submit">{busy ? "Saving…" : "Save variant"}</button></div></fieldset></form></Modal>;
}
function RevisionHistory({ postId, variantId }: { postId: string; variantId: number }) {
  const load = useCallback((signal: AbortSignal) => api.revisions(postId, variantId, signal), [postId, variantId]);
  const remote = useRemote(`${postId}/${variantId}`, load);
  return <><FeatureError message={remote.error} retry={remote.refresh} />{remote.loading && <p role="status">Loading revisions…</p>}{remote.data?.map((revision) => <details className="analysis-result" key={revision.id}><summary>Revision {revision.revision_number} — {revision.origin} — {new Date(revision.created_at).toLocaleString()}</summary><p className="variant-copy">{variantText(revision)}</p></details>)}</>;
}
function PostPlatforms({ post }: { post: Post }) {
  const [platform, setPlatform] = useState<Platform>("facebook"); const [language, setLanguage] = useState<"en" | "bn">("en"); const [preferences, setPreferences] = useState("");
  const load = useCallback((signal: AbortSignal) => api.variants(post.id, signal), [post.id]);
  const remote = useRemote(post.id, load, hasProcessing);
  const [editing, setEditing] = useState<{ variant?: Variant; content: Content } | null>(null);
  const [history, setHistory] = useState<Variant | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const lock = useRef(false);
  const rows = remote.data?.items.filter((item) => item.platform === platform) ?? [];
  const selectedPlatform = platforms.find((item) => item.id === platform)!;
  async function generate() {
    if (lock.current || !post.latestVersionId) return; lock.current = true; setBusy(true); setError(""); setNotice("");
    try { await api.createVariant(post.id, { source_version_id: Number(post.latestVersionId), platform, language, preferences: preferences.trim() || null }); remote.refresh(); }
    catch (error) { setError(featureError(error)); } finally { lock.current = false; setBusy(false); }
  }
  async function copy(content: Content) {
    setError(""); setNotice("");
    try { await navigator.clipboard.writeText(variantText(content)); setNotice("Variant copied. Review the details before publishing."); }
    catch { setError("Copy was unavailable. Select and copy the preview text instead."); }
  }
  const original: Content = { headline: post.headline, body: post.body, offer: post.offer || null, call_to_action: post.cta || null, hashtags: post.hashtags.split(/\s+/).filter(Boolean) };
  return <><Notice>Generated suggestions are drafts for your review. Confirm every offer and product claim before using them.</Notice>
    <details className="panel feature-section"><summary>Original post — version {post.versionNumber ?? 1}</summary><p className="variant-copy">{variantText(original)}</p></details>
    <section className="panel feature-section"><div className="feature-toolbar"><Field label="Platform"><select value={platform} onChange={(e) => { setPlatform(e.target.value as Platform); setError(""); setNotice(""); }}>{platforms.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></Field><Field label="Content language"><select value={language} onChange={(e) => setLanguage(e.target.value as "en" | "bn")}><option value="en">English</option><option value="bn">বাংলা</option></select></Field></div>
      <p>{selectedPlatform.guidance}</p><Field label="Optional preferences"><textarea rows={2} maxLength={2000} value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="For example: keep the tone friendly and explain delivery clearly." /></Field>
      <div className="feature-toolbar"><button className="button primary" disabled={busy || !post.latestVersionId || rows.some(isProcessing)} onClick={() => void generate()}>{busy ? "Requesting…" : `Generate for ${selectedPlatform.name}`}</button><button className="button secondary" disabled={!post.latestVersionId} onClick={() => setEditing({ content: original })}>Write my own variant</button><button className="button secondary" disabled={remote.loading} onClick={remote.refresh}>Refresh variants</button></div>
      <FeatureError message={error} /><FeatureError message={remote.error} retry={remote.refresh} />{notice && <p role="status">{notice}</p>}
    </section>
    {remote.loading && <p role="status">Loading saved content variants…</p>}
    {!remote.loading && !rows.length && !remote.error && <p>No saved {selectedPlatform.name} variants yet. Generate a suggestion or write your own.</p>}
    <div className="feature-grid">{rows.map((variant) => <article className="panel" key={variant.id}><div className="feature-heading"><h2>{selectedPlatform.name} variant</h2><Badge>{variant.status}</Badge></div><small>{new Date(variant.created_at).toLocaleString()} · Source version {variant.source_version_id}</small>
      {isProcessing(variant) && <p role="status">Your draft is {variant.status}. You can continue working.</p>}
      {variant.status === "failed" && <FeatureError message={variant.error_message || "Generation failed. Try generating a new variant or write your own."} />}
      {variant.latest_revision && <><p><Badge>{variant.latest_revision.origin === "ai" ? "AI draft" : variant.latest_revision.origin === "fallback" ? "Fallback draft" : "Seller authored"}</Badge> Revision {variant.latest_revision.revision_number}</p><p className="variant-copy">{variantText(variant.latest_revision)}</p><div className="feature-toolbar"><button className="button secondary" onClick={() => void copy(variant.latest_revision!)}>Copy variant</button><button className="button secondary" disabled={isProcessing(variant)} onClick={() => setEditing({ variant, content: variant.latest_revision! })}>Edit and save</button><button className="text-link" onClick={() => setHistory(variant)}>Revision history</button></div></>}
      <Metadata value={variant.processing_metadata} />
    </article>)}</div>
    {editing && <VariantEditor content={editing.content} onClose={() => setEditing(null)} save={async (content) => {
      if (editing.variant) await api.reviseVariant(post.id, editing.variant.id, content);
      else await api.createVariant(post.id, { source_version_id: Number(post.latestVersionId), platform, language, content });
      setEditing(null); setNotice("Variant saved separately from the original post."); remote.refresh();
    }} />}
    {history && <Modal title="Variant revision history" wide onClose={() => setHistory(null)}><RevisionHistory postId={post.id} variantId={history.id} /></Modal>}
  </>;
}
export function Platforms() {
  const { posts } = useDemo(); const params = useSearchParams(); const [selected, setSelected] = useState(params.get("post") ?? "");
  const post = posts.find((item) => item.id === selected) ?? posts[0];
  return <><PageHeading eyebrow="Platform variants" title="Shape your post for each platform." description="Explore separate content variants while preserving your original promotional post." />
    {!post ? <EmptyState title="Create a post first" description="Platform variants start from a saved promotional post."><ButtonLink href="/posts">Create post</ButtonLink></EmptyState> : <><Field label="Promotional post"><select value={post.id} onChange={(e) => setSelected(e.target.value)}>{posts.map((item) => <option key={item.id} value={item.id}>{item.headline}</option>)}</select></Field><PostPlatforms key={`${post.id}/${post.latestVersionId}`} post={post} /></>}
  </>;
}
