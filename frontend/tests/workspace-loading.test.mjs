import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createTypeScriptLoader } from "./load-typescript.mjs";

const originalFetch = globalThis.fetch;
const originalStorage = globalThis.localStorage;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalStorage;
});
const user = { id: 1, display_name: "Seller", email: "seller@example.com" };
const product = { id: 1, seller_id: 1, name: "Bag", category: "Accessories", price: "120.00", status: "active", currency: "BDT", features: [] };
const version = { id: 3, post_id: 2, version_number: 3, headline: "Bag", body: "A useful everyday canvas bag.", platform: "Facebook", created_at: "2026-12-15T00:00:00Z", hashtags: [] };
// The history may contain a newer revision committed after the list was read.
const post = { id: 2, product_id: 1, latest_version_id: 1, version_number: 1, headline: "Bag", platform: "Facebook" };
function deferred() {
  let resolve; let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function fixture(name) {
  const react = "data:text/javascript," + encodeURIComponent(`export const useSyncExternalStore = (_subscribe, getSnapshot) => getSnapshot(); // ${name}`);
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const store = await createTypeScriptLoader({ react })("../src/lib/store.ts");
  store.clearSession(); store.setSession(user);
  return store;
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test("dashboard data arrives before blocked photos/history, and concurrent loads share their requests", async () => {
  const store = await fixture("progressive-loading");
  const photo = deferred(); const history = deferred(); const calls = [];
  globalThis.fetch = async (url) => {
    const route = new URL(url); calls.push(route.pathname + route.search);
    if (route.pathname === "/me") return Response.json(user);
    if (route.pathname === "/products") return Response.json(route.searchParams.get("status") === "active" ? [product] : []);
    if (route.pathname === "/simulation-runs") return Response.json([]);
    if (route.pathname === "/products/1") return photo.promise;
    if (route.pathname === "/products/1/posts") return Response.json([post]);
    if (route.pathname === "/posts/2/versions") return history.promise;
    throw new Error("Unexpected startup request: " + route.pathname);
  };
  const first = store.loadWorkspace(); const duplicate = store.loadWorkspace();
  assert.equal(first, duplicate);
  await flush();
  assert.equal(store.useWorkspace().status, "ready", "the dashboard must not wait for photo signing or histories");
  assert.equal(store.useWorkspace().catalogReady, false);
  assert.equal(store.useDemo().products.length, 1);
  assert.equal(calls.filter((route) => route === "/me").length, 1);
  assert.ok(calls.some((route) => route.startsWith("/simulation-runs")), "reports start alongside the product lists");
  photo.resolve(Response.json({ ...product, images: [] }));
  await flush();
  history.resolve(Response.json([version, { ...version, id: 1, version_number: 1 }]));
  await first;
  assert.equal(store.useWorkspace().catalogReady, true);
  assert.equal(store.useDemo().posts[0].versionNumber, 3);
  assert.deepEqual(store.useDemo().posts[0].versions.map((item) => item.versionNumber), [1]);
  assert.equal(calls.includes("/posts/2"), false, "version responses already contain the full latest post");
  store.updateDemo((state) => ({ ...state, draft: { ...state.draft, step: 2 } }));
  const data = store.useDemo();
  store.setSession({ ...user, display_name: "Updated seller" });
  assert.equal(store.useWorkspace().catalogReady, true);
  assert.equal(store.useDemo().products, data.products);
  assert.equal(store.useDemo().draft, data.draft);
  assert.equal(store.useDemo().profile.name, "Updated seller");
});

test("a failed detail request keeps the dashboard usable and can be retried", async () => {
  const store = await fixture("detail-retry");
  const photo = deferred(); let failing = true;
  globalThis.fetch = async (url) => {
    const route = new URL(url);
    if (route.pathname === "/me") return Response.json(user);
    if (route.pathname === "/products") return Response.json(route.searchParams.get("status") === "active" ? [product] : []);
    if (route.pathname === "/simulation-runs") return Response.json([]);
    if (route.pathname === "/products/1") return failing ? photo.promise : Response.json({ ...product, images: [] });
    if (route.pathname === "/products/1/posts") return Response.json([]);
    throw new Error("Unexpected request");
  };
  const load = store.loadWorkspace(); await flush();
  photo.reject(new Error("Storage unavailable")); await load;
  assert.equal(store.useWorkspace().status, "ready");
  assert.equal(store.useWorkspace().catalogReady, false);
  assert.equal(store.useDemo().products.length, 1);
  assert.match(store.useWorkspace().error, /refresh failed/);
  failing = false; await store.loadWorkspace();
  assert.equal(store.useWorkspace().catalogReady, true);
  assert.equal(store.useWorkspace().error, "");
});

test("an old account's pending overview cannot populate a different account", async () => {
  const store = await fixture("account-isolation");
  const list = deferred();
  globalThis.fetch = async (url) => {
    const route = new URL(url);
    if (route.pathname === "/me") return Response.json(user);
    if (route.pathname === "/products") return Response.json(await list.promise);
    if (route.pathname === "/simulation-runs") return Response.json([]);
    throw new Error("Old account details must not be fetched");
  };
  const load = store.loadWorkspace(); await flush();
  store.setSession({ id: 2, display_name: "Another seller", email: "another@example.com" });
  list.resolve([product]); await load;
  assert.equal(store.useDemo().profile.name, "Another seller");
  assert.deepEqual(store.useDemo().products, []);
  assert.equal(store.useWorkspace().catalogReady, false);
});
