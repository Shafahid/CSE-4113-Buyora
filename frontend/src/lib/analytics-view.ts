// These sections are versioned JSON objects in the report contract. Read legacy
// snapshots defensively so absent optional fields never break a saved report.
export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function records(value: unknown) { return Array.isArray(value) ? value.map(record) : []; }
export function text(value: unknown, fallback = "Not recorded") { return typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : fallback; }
export function strings(value: unknown) { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; }
export function number(value: unknown, fallback = 0) { return typeof value === "number" && Number.isFinite(value) ? value : fallback; }
export function score(value: unknown) { return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value * 10) / 10}` : "—"; }
export function words(value: unknown) { return text(value).replaceAll("_", " "); }
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a"); link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
