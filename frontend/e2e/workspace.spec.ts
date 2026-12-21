import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

const API = "http://localhost:8013";
const ORIGIN = { Origin: "http://localhost:3013" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAC0lEQVR4nGNgQAYAAA4AAamRc7EAAAAASUVORK5CYII=", "base64");
const photo = { name: "canvas.png", mimeType: "image/png", buffer: png };

async function seed(request: APIRequestContext, name = "Canvas bag") {
  const email = `browser-${crypto.randomUUID()}@example.com`;
  expect((await request.post(`${API}/auth/register`, { headers: ORIGIN, data: { email, password: "browser-only-password", display_name: "Browser Seller" } })).ok()).toBeTruthy();
  expect((await request.post(`${API}/auth/login`, { headers: ORIGIN, data: { email, password: "browser-only-password" } })).ok()).toBeTruthy();
  const product = await (await request.post(`${API}/products`, { headers: ORIGIN, data: { name, category: "Accessories", price: "120.00", description: "An everyday canvas bag with room for books." } })).json();
  const post = await (await request.post(`${API}/products/${product.id}/posts`, { headers: ORIGIN, data: { headline: "Canvas bag", body: "An everyday canvas bag for your books. Price BDT 120.", platform: "Facebook", hashtags: [] } })).json();
  return { product, post };
}
async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
}
async function runFromWizard(page: Page, mode = "quick") {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Simulation size").selectOption(mode);
}

test("landing page restores the real session and updates account links after logout", async ({ page, context }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Create account", exact: true })).toBeVisible();

  await seed(page.request);
  await page.reload();
  const account = header.getByRole("link", { name: "Account settings for Browser Seller", exact: true });
  await expect(account).toBeVisible();
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Account settings", exact: true })).toBeVisible();
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Create account", exact: true })).toHaveCount(0);
  const cookie = (await context.cookies()).find((item) => item.name === "buyora_session");
  expect(cookie?.httpOnly).toBe(true); expect(cookie!.expires).toBeGreaterThan(0);
  await noPageOverflow(page);
  await page.reload();
  await expect(account).toBeVisible();
  await account.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await page.goto("/");
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();

  await seed(page.request);
  await page.reload();
  await expect(account).toBeVisible();
  expect((await page.request.post(`${API}/auth/logout`, { headers: ORIGIN })).ok()).toBeTruthy();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
});

test("landing session checks can recover from a network error without claiming the user is signed out", async ({ page }) => {
  await seed(page.request);
  await page.route(`${API}/me`, (route) => route.abort("failed"));
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: "Retry account check", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await page.unroute(`${API}/me`);
  await header.getByRole("button", { name: "Retry account check", exact: true }).click();
  await expect(header.getByRole("link", { name: "Account settings for Browser Seller", exact: true })).toBeVisible();
});

test("workspace header offers sign-out beside theme with no sidebar promotion", async ({ page, isMobile }, info) => {
  await seed(page.request);
  await page.goto("/market");
  const header = page.getByRole("banner");
  const signOut = header.getByRole("button", { name: "Sign out", exact: true });
  await expect(signOut).toBeVisible();
  await expect(header.getByRole("button", { name: /Switch to .* mode/ })).toBeVisible();
  const actions = signOut.locator("..");
  await expect(actions.getByRole("button", { name: /Switch to .* mode/ })).toBeVisible();
  if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.locator(".sidebar-note")).toHaveCount(0);
  await expect(page.getByRole("complementary").getByText("A little clarity.", { exact: false })).toHaveCount(0);
  if (isMobile) await page.getByRole("button", { name: "Close menu" }).click();
  await noPageOverflow(page);
  await page.screenshot({ path: info.outputPath("workspace-header.png") });

  await page.route(`${API}/auth/logout`, (route) => route.fulfill({ status: 503, json: { detail: "Session service unavailable" } }));
  await signOut.click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not sign out" })).toContainText("Session service unavailable");
  await expect(signOut).toBeEnabled();
  await expect(page).toHaveURL(/market/);
  expect((await page.request.get(`${API}/me`)).ok()).toBeTruthy();
  await page.unroute(`${API}/auth/logout`);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  expect((await page.request.get(`${API}/me`)).status()).toBe(401);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/login\?next=/);
});

test("dashboard opens before slow catalog details and preserves its cache through landing", async ({ page }, info) => {
  await seed(page.request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let blocked = 0;
  const details = /\/(?:products\/\d+|posts\/\d+\/versions)$/;
  await page.route(details, async (route) => { blocked++; await gate; await route.continue(); });
  try {
    await page.goto("/");
    await expect(page.getByRole("banner").getByRole("link", { name: "Account settings for Browser Seller" })).toBeVisible();
    const started = Date.now();
    await page.getByRole("contentinfo").getByRole("link", { name: "Overview", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome, Browser.", exact: true })).toBeVisible();
    const duration = Date.now() - started;
    await info.attach("dashboard-navigation-timing", { body: JSON.stringify({ elapsed_ms: duration, detail_requests_held_open: true }), contentType: "application/json" });
    console.log(`${info.project.name}: dashboard visible in ${duration}ms while catalog detail requests remain blocked`);
    await expect.poll(() => blocked).toBeGreaterThan(0);
    await expect(page.locator(".stat-card").filter({ hasText: "Your products" }).locator(".stat-value")).toContainText("01");
    await page.getByRole("contentinfo").getByRole("link", { name: "Products & posts", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Loading your products and posts…", exact: true })).toBeVisible();
  } finally { release(); await page.unrouteAll({ behavior: "wait" }); }
  await expect(page.getByRole("button", { name: "View Canvas bag", exact: true })).toBeVisible();

  // Verifying the same cookie identity on the landing page must retain the cache.
  await page.getByRole("contentinfo").getByRole("link", { name: "Buyora home", exact: true }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Account settings for Browser Seller" })).toBeVisible();
  let releaseRefresh!: () => void;
  const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  await page.route(`${API}/products?*`, async (route) => { await refreshGate; await route.continue(); });
  try {
    await page.getByRole("contentinfo").getByRole("link", { name: "Overview", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome, Browser.", exact: true })).toBeVisible();
    await expect(page.locator(".stat-card").filter({ hasText: "Your products" }).locator(".stat-value")).toContainText("01");
    await noPageOverflow(page);
  } finally { releaseRefresh(); await page.unrouteAll({ behavior: "wait" }); }
});

test("simulation setup always opens at Product & post while preserving draft contents", async ({ page, isMobile }) => {
  await seed(page.request);
  await page.goto("/products");
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await runFromWizard(page);
  await expect(page.locator('.wizard-step[aria-current="step"]')).toContainText("Buyer personas");

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "New simulation", exact: true }).click();
  await expect(page.locator('.wizard-step[aria-current="step"]')).toContainText("Product & post");
  await expect(page.getByRole("textbox", { name: "Headline", exact: true })).toHaveValue("Canvas bag");
  await runFromWizard(page);

  if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation", { name: "Workspace navigation", exact: true }).getByRole("link", { name: "Run simulation", exact: true }).click();
  await expect(page.locator('.wizard-step[aria-current="step"]')).toContainText("Product & post");
  await runFromWizard(page);

  await page.reload();
  await expect(page.locator('.wizard-step[aria-current="step"]')).toContainText("Product & post");
  await expect(page.getByRole("textbox", { name: "Headline", exact: true })).toHaveValue("Canvas bag");
  await runFromWizard(page);
  await page.getByRole("navigation", { name: "Workspace footer navigation" }).getByRole("link", { name: "Run a simulation", exact: true }).click();
  await expect(page.locator('.wizard-step[aria-current="step"]')).toContainText("Product & post");
});

test("seller journey: photos, sourced market insights, four platforms, simulation, analytics and PDF", async ({ page }, info) => {
  const errors: string[] = []; page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Shafayet Test Seller");
  await page.getByLabel("Email address").fill(`seller-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: false }).first().fill("browser-only-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/products");
  await page.getByRole("button", { name: "Add product", exact: true }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Close dialog" }).focus();
  await page.keyboard.press("Tab");
  await expect(dialog.getByLabel("Add product photo")).toBeFocused();
  await dialog.getByLabel("Product name").fill("Canvas bag");
  await dialog.getByLabel("Price (BDT)").fill("120");
  await dialog.getByLabel("Description", { exact: true }).fill("An everyday canvas bag for books and shopping.");
  await dialog.getByLabel("Add product photo").setInputFiles(photo);
  await dialog.getByRole("button", { name: "Save product" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "View Canvas bag", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Analyze photo", exact: true }).click();
  await expect(dialog.getByText("AI advice:", { exact: false }).first()).toBeVisible();
  await expect(dialog.getByText("browser-test-double", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Edit Canvas bag", exact: true }).click();
  await page.getByLabel("Replace selected photo").setInputFiles({ ...photo, name: "replacement.png" });
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByRole("button", { name: "View Canvas bag", exact: true }).click();
  await expect(page.getByText("These findings belong to a previous version", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Analyze photo", exact: true }).click();
  await expect(page.getByLabel("Saved analysis")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.goto("/market");
  await page.getByRole("button", { name: "Add evidence", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Competitor name").fill("Nearby Store");
  await dialog.getByLabel("Competitor product").fill("Canvas bag");
  await dialog.getByLabel("Observed price", { exact: true }).fill("125");
  await dialog.getByLabel("Source URL").fill("https://example.com/canvas");
  await dialog.getByLabel("Source note").fill("Seller observed this public listing.");
  await dialog.getByRole("button", { name: "Save evidence" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("checkbox", { name: "Use Nearby Store in analysis" }).check();
  await page.getByRole("button", { name: "Analyze selected evidence" }).click();
  await expect(page.getByRole("heading", { name: "AI interpretation — review against your sources" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View source" }).first()).toHaveAttribute("href", "https://example.com/canvas");
  await noPageOverflow(page);
  await page.getByRole("heading", { name: "Market insights", exact: true }).click();
  await page.screenshot({ path: info.outputPath("market.png"), fullPage: true });

  await page.goto("/posts");
  await page.getByRole("button", { name: "Create post", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Headline").fill("Everyday canvas bag");
  await dialog.getByLabel("Caption").fill("An everyday canvas bag for your books and shopping. Price BDT 120.");
  await dialog.getByRole("button", { name: /Save/ }).click();
  await expect(dialog).not.toBeVisible();
  await page.goto("/platforms");
  for (const [id, name] of [["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["whatsapp", "WhatsApp"]]) {
    await page.getByRole("combobox", { name: "Platform", exact: true }).selectOption(id);
    await page.getByRole("button", { name: `Generate for ${name}`, exact: true }).click();
    await expect(page.getByText(`Fixture caption for ${id}: everyday canvas bag.`, { exact: false })).toBeVisible();
  }
  await page.getByRole("button", { name: "Edit and save", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Caption", exact: true }).fill("Edited WhatsApp caption with verified delivery details.");
  await page.getByRole("button", { name: "Save variant", exact: true }).click();
  await page.reload();
  await page.getByRole("combobox", { name: "Platform", exact: true }).selectOption("whatsapp");
  await expect(page.getByText("Edited WhatsApp caption with verified delivery details.", { exact: false })).toBeVisible();
  await expect(page.getByText("Seller authored", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Revision history", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/Revision 1 — ai/)).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.goto("/products");
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await runFromWizard(page);
  await page.getByText("Attach optional image and market findings", { exact: false }).click();
  const attachments = page.locator(".analysis-checkbox input");
  await expect(attachments).toHaveCount(2);
  await attachments.nth(0).check(); await attachments.nth(1).check();
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  await expect(page).toHaveURL(/reports\//, { timeout: 45000 });
  const firstUrl = page.url();
  await page.getByRole("tab", { name: "Advanced analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Score distributions", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Advanced analytics" }).getByText("5 / 5", { exact: true })).toBeVisible();
  await expect(page.getByText("Photo analysis", { exact: false }).last()).toBeVisible();
  await page.getByRole("heading", { name: "Advanced analytics", exact: true }).click();
  await page.screenshot({ path: info.outputPath("advanced-report.png"), fullPage: true });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF", exact: true }).click();
  const pdf = await download; expect(pdf.suggestedFilename()).toMatch(/^buyora-report-.*\.pdf$/);
  const stream = await pdf.createReadStream(); const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe("%PDF");

  await page.getByRole("button", { name: "Run fresh simulation", exact: true }).click();
  await runFromWizard(page, "standard");
  await page.getByRole("button", { name: "Run fresh simulation", exact: true }).click();
  await expect(page).toHaveURL(/reports\//, { timeout: 45000 });
  expect(page.url()).not.toBe(firstUrl);
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "Score comparison", exact: true })).toBeVisible();
  await expect(page.getByText(/Persona counts differ/)).toBeVisible();
  await noPageOverflow(page); expect(errors).toEqual([]);
});

test("optional service, rate limit, network and PDF failures preserve the workspace", async ({ page }) => {
  const { product } = await seed(page.request);
  await page.request.post(`${API}/products/${product.id}/images`, { headers: ORIGIN, multipart: { file: photo } });
  await page.goto("/products");
  await page.getByRole("button", { name: "View Canvas bag", exact: true }).click();
  const analyses = /\/products\/\d+\/images\/\d+\/analyses(?:\?.*)?$/;
  await page.route(analyses, async (route) => {
    if (route.request().method() === "POST") await route.fulfill({ status: 503, json: { detail: "Image analysis is temporarily unavailable" } });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Analyze photo", exact: true }).click();
  await expect(page.locator(".feature-error[role=alert]")).toContainText("temporarily unavailable");
  await page.unroute(analyses);
  await page.route(analyses, async (route) => {
    if (route.request().method() === "POST") await route.fulfill({ status: 429, headers: { "Retry-After": "45", "Access-Control-Expose-Headers": "Retry-After" }, json: { detail: "AI request limit reached" } });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Analyze photo", exact: true }).click();
  await expect(page.locator(".feature-error[role=alert]")).toContainText("Try again in 45 seconds");
  await page.unroute(analyses);
  let saved: Record<string, unknown> | undefined; let reads = 0;
  await page.route(analyses, async (route) => {
    if (route.request().method() === "POST") {
      const response = await route.fetch(); saved = await response.json();
      await route.fulfill({ response, json: { ...saved, status: "pending", analysis_result: null } });
    } else if (saved && reads++ === 0) {
      await route.fulfill({ json: { items: [{ ...saved, status: "processing", analysis_result: null }], total: 1, limit: 100, offset: 0 } });
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Analyze photo", exact: true }).click();
  await expect(page.getByText("Your analysis is processing.", { exact: false })).toBeVisible();
  await expect(page.getByText("AI advice:", { exact: false }).first()).toBeVisible();
  await page.unroute(analyses);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await runFromWizard(page);
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  await expect(page).toHaveURL(/reports\//, { timeout: 45000 });
  await page.route(/\/reports\/[^/]+\/pdf$/, (route) => route.fulfill({ status: 500, json: { detail: "Report PDF could not be generated" } }));
  await page.getByRole("button", { name: "Download PDF", exact: true }).click();
  await expect(page.locator(".feature-error[role=alert]")).toContainText("Report PDF could not be generated");
  await page.getByRole("tab", { name: "Advanced analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Score distributions", exact: true })).toBeVisible();
  const analytics = /\/reports\/[^/]+\/analytics\?.*/;
  await page.route(analytics, (route) => route.abort("failed"));
  await page.getByRole("button", { name: "Refresh analytics" }).click();
  await expect(page.locator(".feature-error[role=alert]").last()).toContainText("Could not reach the server");
  await page.unroute(analytics);
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator(".feature-error[role=alert]").filter({ hasText: "Could not reach the server" })).toHaveCount(0);
  await page.route(analytics, (route) => route.fulfill({ status: 401, json: { detail: "Not authenticated" } }));
  await page.getByRole("button", { name: "Refresh analytics" }).click();
  await expect(page).toHaveURL(/login\?next=/);
});

for (const [mode, count] of [["deep", 20], ["extended", 30]] as const) {
  test(`${mode} simulation sends and renders ${count} selected personas`, async ({ page }) => {
    await seed(page.request); await page.goto("/products");
    await page.getByRole("button", { name: "Simulate", exact: true }).click();
    await runFromWizard(page, mode);
    const request = page.waitForRequest((value) => value.method() === "POST" && value.url().endsWith("/simulation-runs"));
    await page.getByRole("button", { name: "Run simulation", exact: true }).click();
    const input = (await request).postDataJSON(); expect(input.personas).toHaveLength(count); expect(input.mode).toBe(mode);
    await expect(page).toHaveURL(/reports\//, { timeout: 45000 });
    await page.getByRole("tab", { name: "Advanced analytics", exact: true }).click();
    await expect(page.getByRole("region", { name: "Advanced analytics" }).getByText(`${count} / ${count}`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next personas" }).click();
    await expect(page.getByText(`Page 2 · ${count} perspectives`, { exact: true })).toBeVisible();
    await noPageOverflow(page);
  });
}

test("partial Bangla reports exclude failed personas and retain accessible spread results", async ({ page }) => {
  await seed(page.request, "Partial fixture bag"); await page.goto("/products");
  await page.getByRole("button", { name: "Simulate", exact: true }).click();
  await page.getByRole("combobox", { name: "Response language", exact: true }).selectOption("bn");
  await runFromWizard(page);
  await page.getByRole("button", { name: "Run simulation", exact: true }).click();
  await expect(page).toHaveURL(/reports\//, { timeout: 45000 });
  await page.getByRole("tab", { name: "Advanced analytics", exact: true }).click();
  const analytics = page.getByRole("region", { name: "Advanced analytics" });
  await expect(analytics.getByText("4 / 5", { exact: true })).toBeVisible();
  await expect(analytics.getByText("ডেলিভারিসহ মোট দাম কত?", { exact: true }).first()).toBeVisible();
  const id = page.url().split("/").at(-1);
  const data = await (await page.request.get(`${API}/reports/${id}/analytics`)).json();
  expect(data.failed_count).toBe(1); expect(data.dimension_distributions.Trust.count).toBe(4);
  await page.getByRole("tab", { name: "Spread simulation", exact: true }).click();
  await page.getByText("View the illustrative spread as a table", { exact: true }).click();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(61);
  await noPageOverflow(page);
});
