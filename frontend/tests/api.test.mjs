import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createTypeScriptLoader } from "./load-typescript.mjs";

const load = createTypeScriptLoader();
const { api } = await load("../src/lib/api.ts");
const { request, ApiError } = await load("../src/lib/api-client.ts");
const { analysisIds, simulationMode } = await load("../src/lib/analysis-selection.ts");
const { initialState } = await load("../src/lib/demo-data.ts");
const { validWorkspace } = await load("../src/lib/persistence.ts");
const { personaInputSignature } = await load("../src/lib/persona-adaptation.ts");
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("API requests preserve credentials, exact routes, language, provenance inputs and multipart uploads", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url), options });
    return options.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({});
  };
  const file = new File(["image"], "photo.png", { type: "image/png" });
  await api.replaceImage(1, 2, file);
  await api.analyzeImage(1, 2, "bn");
  await api.evidence(1);
  await api.evidence(1, 20, "bag & tote");
  await api.analyzeMarket(1, [3, 4], "en");
  await api.createVariant(5, { source_version_id: 6, platform: "whatsapp", language: "bn" });
  await api.reviseVariant(5, 7, { headline: "Bag", body: "A seller-edited caption", hashtags: [] });
  await api.analytics("report", 10);
  assert.ok(calls.every(({ options }) => options.credentials === "include"));
  assert.equal(calls[0].url.pathname, "/products/1/images/2");
  assert.equal(calls[0].options.method, "PUT");
  assert.equal(calls[0].options.headers.has("Content-Type"), false);
  assert.equal(calls[0].options.body.get("file").name, "photo.png");
  assert.deepEqual(JSON.parse(calls[1].options.body), { language: "bn" });
  assert.equal(calls[2].url.searchParams.has("q"), false, "blank search is rejected by the API");
  assert.equal(calls[3].url.searchParams.get("q"), "bag & tote");
  assert.deepEqual(JSON.parse(calls[4].options.body), { competitor_evidence_ids: [3, 4], language: "en" });
  assert.equal(calls[5].url.pathname, "/posts/5/variants");
  assert.equal(calls[6].url.pathname, "/posts/5/variants/7/revisions");
  assert.equal(calls[7].url.searchParams.get("offset"), "10");
});

test("PDF downloads preserve binary contents and sanitize supplied filenames; errors remain actionable", async () => {
  globalThis.fetch = async () => new Response("%PDF-fixture", { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="../report.pdf"' } });
  const pdf = await api.pdf("saved");
  assert.equal(await pdf.blob.text(), "%PDF-fixture");
  assert.equal(pdf.filename, ".._report.pdf");
  globalThis.fetch = async () => new Response("login html", { headers: { "Content-Type": "text/html" } });
  await assert.rejects(api.pdf("saved"), /did not return a PDF/);
  globalThis.fetch = async () => Response.json({ detail: "Report PDF could not be generated" }, { status: 500 });
  await assert.rejects(api.pdf("saved"), (error) => error instanceof ApiError && error.status === 500 && error.message.includes("could not be generated"));
});

test("AI rate limits preserve Retry-After without changing authentication or network handling", async () => {
  globalThis.fetch = async () => Response.json({ detail: "AI request rate limit reached" }, { status: 429, headers: { "Retry-After": "45" } });
  await assert.rejects(request("/expensive"), (error) => error.status === 429 && error.retryAfter === 45);
  globalThis.fetch = async () => Response.json({}, { status: 503 });
  await assert.rejects(request("/expensive"), (error) => error.status === 503 && error.message.includes("temporarily unavailable"));
});

test("optional selections are product-scoped, validated on reload, and included in persona input signatures", () => {
  const state = structuredClone(initialState);
  const draft = state.draft;
  const product = state.products.find((item) => item.id === draft.productId);
  const signature = personaInputSignature(draft, product);
  draft.analysisSelection = { productId: draft.productId, imageIds: [1], marketIds: [2] };
  assert.ok(validWorkspace(state));
  assert.deepEqual(analysisIds(draft), { image_analysis_ids: [1], market_analysis_ids: [2] });
  assert.notEqual(personaInputSignature(draft, product), signature);
  assert.deepEqual(analysisIds({ ...draft, productId: "another-product" }), { image_analysis_ids: [], market_analysis_ids: [] });
  draft.analysisSelection.imageIds = [1, 1]; assert.equal(validWorkspace(state), false);
  draft.analysisSelection.imageIds = [0]; assert.equal(validWorkspace(state), false);
  draft.analysisSelection.imageIds = []; draft.analysisSelection.marketIds = [1, 2, 3, 4, 5, 6]; assert.equal(validWorkspace(state), false);
  assert.deepEqual([5, 10, 20, 30, 7].map(simulationMode), ["quick", "standard", "deep", "extended", "custom"]);
});
