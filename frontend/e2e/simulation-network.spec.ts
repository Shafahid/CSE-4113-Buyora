import { test, expect, type APIRequestContext } from "@playwright/test";
import type { ApiSchemas } from "../src/lib/api-schema";

const API = "http://localhost:8013";
const headers = { Origin: "http://localhost:3013" };

async function savedRun(request: APIRequestContext, count = 5) {
  const email = `network-${crypto.randomUUID()}@example.com`;
  const account = { email, password: "browser-only-password", display_name: "Network Seller" };
  expect((await request.post(`${API}/auth/register`, { headers, data: account })).ok()).toBeTruthy();
  expect((await request.post(`${API}/auth/login`, { headers, data: account })).ok()).toBeTruthy();
  const product = await (await request.post(`${API}/products`, { headers, data: { name: "Network canvas bag", category: "Accessories", price: "120.00", description: "Canvas bag for everyday books." } })).json();
  const post = await (await request.post(`${API}/products/${product.id}/posts`, { headers, data: { headline: "Your everyday canvas bag", body: "A roomy canvas bag for books. BDT 120.", platform: "Facebook", hashtags: [] } })).json();
  const options: ApiSchemas["SimulationOptions"] = await (await request.get(`${API}/simulation-options`)).json();
  const created = await request.post(`${API}/simulation-runs`, { headers, data: { request_id: crypto.randomUUID(), post_version_id: post.latest_version.id, personas: options.profiles.slice(0, count), language: "en", mode: count === 30 ? "extended" : "quick" } });
  expect(created.ok()).toBeTruthy();
  const run: ApiSchemas["RunResponse"] = await created.json();
  let completed = run;
  await expect.poll(async () => {
    completed = await (await request.get(`${API}/simulation-runs/${run.id}`)).json();
    return completed.status;
  }).toBe("completed");
  return completed;
}

// Keep API-backed fixture results on screen long enough to inspect intermediate
// states. Production polling and routing stay unchanged; no live AI is called.
function inProgress(saved: ApiSchemas["RunResponse"]): ApiSchemas["RunResponse"] {
  const statuses = ["completed", "running", "queued", "queued", "failed"];
  return { ...saved, status: "running", stage: "evaluating", completed: 1, failed: 1, queued: saved.total - 3, running: 1, processed: 2, processing_percent: Math.round(2 / saved.total * 100),
    evaluations: saved.evaluations.map((item, index) => ({ ...item, status: statuses[index] ?? "queued", output: index === 0 ? item.output : null, error_code: index === 4 ? "invalid_output" : null })),
  };
}

test("buyer network follows progress events, supports inspection and retains report navigation", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const saved = await savedRun(page.request);
  let progress = inProgress(saved);
  await page.route(`**/simulation-runs/${saved.id}/progress`, (route) => route.fulfill({ json: progress }));
  await page.goto(`/simulate?run=${saved.id}`);
  const network = page.getByRole("group", { name: "Interactive 3D buyer network", exact: true });
  await expect(network).toHaveAttribute("data-ready", "true");
  await expect(network.locator("canvas")).toBeVisible();
  await expect(network.getByRole("button")).toHaveCount(5);
  await expect(network.locator('[data-state="queued"]')).toHaveCount(2);
  await expect(network.locator('[data-state="evaluating"]')).toHaveCount(1);
  await expect(network.locator('[data-state="failed"]')).toHaveCount(1);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByRole("article", { name: "Post under review" })).toContainText("Your everyday canvas bag");
  const buyer = saved.evaluations[0];
  const firstBuyer = network.getByRole("button", { name: `Inspect ${buyer.profile.name}: Has questions`, exact: true });
  await expect(firstBuyer.locator("strong")).toBeVisible();
  await expect(firstBuyer.locator("small")).toHaveText("Has questions");
  await expect(firstBuyer.locator("small")).toBeVisible();
  const bubbles = network.locator("button[data-buyer] span[lang]");
  await expect(bubbles).toHaveCount(0);
  const originalPosition = await firstBuyer.evaluate(node => node.style.transform);
  await expect.poll(() => firstBuyer.evaluate(node => node.style.transform)).not.toBe(originalPosition);
  await network.locator("canvas").evaluate(canvas => { canvas.dataset.originalScene = "true"; });
  // The sphere is deliberately moving. Aim the pointer at its projected center,
  // as a seller would, instead of waiting for a stationary bounding box.
  const target = (await firstBuyer.boundingBox())!;
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;
  if (info.project.use.hasTouch) {
    await page.touchscreen.tap(x, y);
    await expect(bubbles).toHaveCount(0);
  } else {
    await page.mouse.move(x, y);
    await expect(bubbles).toHaveCount(1);
    await expect(bubbles).toHaveText(buyer.output!.comment);
    await page.mouse.click(x, y);
    await page.mouse.move(1, 1);
    await expect(bubbles).toHaveCount(0);
  }
  await expect(firstBuyer.locator("strong")).toBeVisible();
  const inspector = page.getByRole("region", { name: "Buyer details", exact: true });
  await expect(inspector).toContainText(buyer.profile.need);
  await expect(inspector).toContainText(buyer.output!.comment);
  const transform = await network.locator('[data-state="evaluating"]').getAttribute("style");
  await page.getByRole("button", { name: "Zoom in on buyer network", exact: true }).click();
  await expect.poll(() => network.locator('[data-state="evaluating"]').getAttribute("style")).not.toBe(transform);
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  const canvas = network.locator("canvas");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 35);
  await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height - 60, { steps: 8 }); await page.mouse.up();
  const feed = page.getByRole("log", { name: "Buyer comment feed" });
  await expect(feed.getByRole("article")).toHaveCount(1);
  progress = { ...progress, completed: 2, running: 0, processed: 3, processing_percent: 60,
    evaluations: progress.evaluations.map((item, index) => index === 1 ? saved.evaluations[index] : item) };
  await expect(feed.getByRole("article")).toHaveCount(2);
  await expect(network.locator("canvas[data-original-scene]")).toHaveCount(1);
  await expect(bubbles).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
  await page.getByRole("button", { name: "Show buyer list", exact: true }).click();
  await expect(page.getByRole("button", { name: "Show network", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "Show network", exact: true }).click();
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  await page.screenshot({ path: info.outputPath("buyer-network.png"), fullPage: true });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await expect(network.locator('[data-state="completed"]').first()).toHaveCSS("--node-color", "#e8c082");
  await page.screenshot({ path: info.outputPath("buyer-network-dark.png"), fullPage: true });
  progress = saved;
  await expect(page).toHaveURL(new RegExp(`/reports/${saved.id}`));
  expect(errors).toEqual([]);
});

test("buyers remain accessible with reduced motion and unavailable WebGL", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      if (String(args[0]).startsWith("webgl")) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  const saved = await savedRun(page.request);
  const progress = inProgress(saved);
  await page.route(`**/simulation-runs/${saved.id}/progress`, (route) => route.fulfill({ json: progress }));
  await page.goto(`/simulate?run=${saved.id}`);
  await expect(page.getByText("3D is unavailable in this browser.", { exact: false })).toBeVisible();
  const network = page.getByRole("group", { name: "Interactive 3D buyer network", exact: true });
  await expect(network.getByRole("button")).toHaveCount(5);
  const failed = saved.evaluations[4];
  const node = network.getByRole("button", { name: `Inspect ${failed.profile.name}: Needs retry`, exact: true });
  await node.focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Buyer details", exact: true })).toContainText("The model returned an incomplete assessment.");
  const active = network.locator('[data-state="evaluating"] > span').first();
  await expect.poll(() => active.evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("buyer-network-fallback-dark.png"), fullPage: true });
});

test("an extended audience retains all 30 buyers and controls with reduced motion", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const saved = await savedRun(page.request, 30);
  const progress = inProgress(saved);
  await page.route(`**/simulation-runs/${saved.id}/progress`, (route) => route.fulfill({ json: progress }));
  await page.goto(`/simulate?run=${saved.id}`);
  const network = page.getByRole("group", { name: "Interactive 3D buyer network", exact: true });
  await expect(network).toHaveAttribute("data-ready", "true");
  await expect(network.getByRole("button")).toHaveCount(30);
  await page.getByRole("button", { name: "Zoom out of buyer network", exact: true }).click();
  await page.screenshot({ path: info.outputPath("buyer-network-extended.png"), fullPage: true });
  await page.getByRole("button", { name: "Show buyer list", exact: true }).click();
  const last = saved.evaluations.at(-1)!;
  await network.getByRole("button", { name: `Inspect ${last.profile.name}: Queued`, exact: true }).click();
  await expect(page.getByRole("region", { name: "Buyer details", exact: true })).toContainText(last.profile.need);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
