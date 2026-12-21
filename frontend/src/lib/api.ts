import { jsonBody, request, requestResponse } from "./api-client";
import type { ApiSchemas } from "./api-schema";

type Id = string | number;
export const api = {
  replaceImage(product: Id, image: Id, file: File) {
    const body = new FormData(); body.append("file", file);
    return request<ApiSchemas["ImageResponse"]>(`/products/${product}/images/${image}`, { method: "PUT", body });
  },
  imageAnalyses: (product: Id, image: Id, signal?: AbortSignal) => request<ApiSchemas["AnalysisList"]>(`/products/${product}/images/${image}/analyses?limit=100`, { signal }),
  analyzeImage: (product: Id, image: Id, language: "en" | "bn") => request<ApiSchemas["AnalysisResponse"]>(`/products/${product}/images/${image}/analyses`, { method: "POST", ...jsonBody({ language }) }),
  evidence: (product: Id, offset = 0, q = "", signal?: AbortSignal) => request<ApiSchemas["EvidenceList"]>(`/competitor-evidence?${new URLSearchParams({ product_id: String(product), offset: String(offset), limit: "20", ...(q.trim() ? { q: q.trim() } : {}) })}`, { signal }),
  saveEvidence: (data: ApiSchemas["EvidenceFields"], id?: Id) => id === undefined
    ? request<ApiSchemas["EvidenceResponse"]>("/competitor-evidence", { method: "POST", ...jsonBody(data) })
    : request<ApiSchemas["EvidenceResponse"]>(`/competitor-evidence/${id}`, { method: "PATCH", ...jsonBody(data) }),
  deleteEvidence: (id: Id) => request<void>(`/competitor-evidence/${id}`, { method: "DELETE" }),
  markets: (product: Id, signal?: AbortSignal) => request<ApiSchemas["MarketList"]>(`/products/${product}/market-analyses?limit=100`, { signal }),
  analyzeMarket: (product: Id, ids: number[], language: "en" | "bn") => request<ApiSchemas["MarketResponse"]>(`/products/${product}/market-analyses`, { method: "POST", ...jsonBody({ competitor_evidence_ids: ids, language }) }),
  variants: (post: Id, signal?: AbortSignal) => request<ApiSchemas["VariantList"]>(`/posts/${post}/variants?limit=100`, { signal }),
  createVariant: (post: Id, data: ApiSchemas["VariantCreate"]) => request<ApiSchemas["VariantResponse"]>(`/posts/${post}/variants`, { method: "POST", ...jsonBody(data) }),
  reviseVariant: (post: Id, variant: Id, content: ApiSchemas["VariantContent"]) => request<ApiSchemas["RevisionResponse"]>(`/posts/${post}/variants/${variant}/revisions`, { method: "POST", ...jsonBody(content) }),
  revisions: (post: Id, variant: Id, signal?: AbortSignal) => request<ApiSchemas["RevisionResponse"][]>(`/posts/${post}/variants/${variant}/revisions`, { signal }),
  analytics: (report: Id, offset = 0, signal?: AbortSignal) => request<ApiSchemas["ReportAnalytics"]>(`/reports/${report}/analytics?offset=${offset}&limit=10`, { signal }),
  async pdf(report: Id) {
    const response = await requestResponse(`/reports/${report}/pdf`);
    if (!response.headers.get("Content-Type")?.includes("application/pdf")) throw new Error("The server did not return a PDF. Please try again.");
    const name = response.headers.get("Content-Disposition")?.match(/filename="?([^";]+)"?/i)?.[1];
    return { blob: await response.blob(), filename: name?.replace(/[\\/\x00-\x1f]/g, "_") || `buyora-report-${report}.pdf` };
  },
};
