import { defineConfig, devices } from "@playwright/test";

const python = process.platform === "win32" ? "../backend/.venv/Scripts/python.exe" : "../backend/.venv/bin/python";
export default defineConfig({
  testDir: "./e2e",
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:3013", actionTimeout: 15000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: `"${python}" -B ../backend/tests/frontend_api_fixture.py 8013 --phase2`, url: "http://localhost:8013/api/v1/health/live", reuseExistingServer: false, timeout: 60000 },
    { command: "node e2e/serve.mjs", url: "http://localhost:3013/login", reuseExistingServer: false, timeout: 180000 },
  ],
});
