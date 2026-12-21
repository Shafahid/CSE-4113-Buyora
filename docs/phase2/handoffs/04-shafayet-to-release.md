# Stage 4 — Shafayet to release verification

Prepared: 2026-12-15. Contract version: **1.0**. Target migration: **0018**.
Working branch: `feat/phase2-frontend`. Implementation is local; this document
does not record a PR merge, teammate approval, staging deployment or release.

## Implementation

- **SF1 / Products:** Existing photo upload, preview and removal now include
  replacement through the approved `PUT` endpoint. Open a product to request
  English or Bangla photo analysis, follow saved-job status, review earlier
  results, and distinguish previous-photo findings from current-photo findings.
  Observations, AI advice, severity, suggestions and provenance are separate.
- **SF2 / Competitor insights (`/market`):** Product-scoped evidence creation,
  editing, deletion, search and pagination; source URL/note and observation date
  stay visible. Select up to 20 records for grounded market analysis. Saved
  evidence and comparability limitations are shown separately from AI advice.
  Insufficient evidence does not produce invented comparison charts.
- **SF2 / Platform variants (`/platforms`):** Facebook, Instagram, TikTok and
  WhatsApp drafts; English/Bangla selection; seller preferences; generation,
  preview, copy, manual authoring, append-only edits and revision history.
  AI/fallback/seller origin badges remain visible. Original posts are preserved.
- **SF3 / Reports:** An Advanced analytics tab consumes server aggregations:
  dimension means/medians/ranges, persona and budget segments, trust cues,
  purchase intent, objections, information gaps, recommendations and paginated
  persona responses. Simulation labels and model/prompt/rules versions appear
  alongside results. Optional photo/market snapshots retain their saved sources.
- **SF3 / Comparison and PDF:** Completed server reports use `/reports/compare`,
  including count/version warnings. PDF downloads use the authenticated binary
  endpoint and the response filename. CORS additionally exposes
  `Content-Disposition`; no request/response schema or migration changed.
- **Integration:** The simulation wizard offers 5/10/20/30-persona presets and
  optional completed-analysis attachments. Product-scoped attachment selections
  persist in drafts and participate in preview, adaptation and request identity.
- **SF4:** Focusable scrolling tables, keyboard-accessible photo inputs,
  responsive feature layouts, an accessible spread-table alternative,
  cancellation of stale reads, bounded job polling and recoverable errors.
  Session expiry uses the existing account-clearing/re-login flow. Rate-limit
  messages preserve `Retry-After`; optional-feature failures leave core work usable.

## Reproducible checks

From `frontend/`:

```powershell
npm ci --no-audit --no-fund
npm test
npm run test:integration
npm run lint
npx tsc --noEmit
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests build the frontend with the isolated API at
`http://localhost:8013` and serve it at `http://localhost:3013`. Those ports must
be free. The test backend uses a temporary SQLite database, memory image
storage and explicit fake AI adapters. It never reads the developer `.env` or
calls a paid model. It also accepts the current evaluator retry-feedback
argument, preventing accidental fallback-only coverage.

The suite covers a complete seller journey, all four platform drafts and
simulation sizes, saved revisions, optional analysis attachments, report
comparison, binary PDF export, pending-job polling, 429/503/network/PDF errors,
session expiry, and partial Bangla reports. Desktop and mobile Chromium projects
run in CI; traces, screenshots and the HTML report are uploaded on failure.

From `backend/`:

```powershell
uv sync --locked
uv run ruff check .
uv run ruff format --check .
uv run pytest -q
```

Local verification (2026-12-15): frontend unit tests **41 passed**, isolated
FastAPI integration test **1 passed**, TypeScript/ESLint and production build
passed. Backend Ruff lint/format passed across **141 files**; pytest:
**307 passed, 4 skipped** (opt-in disposable PostgreSQL checks were not rerun).
Final browser run: **10 passed in 3.4 minutes**, across desktop Chromium and
Pixel 7 mobile emulation, with normal process cleanup. This verifies local
behavior; it does not imply a remote CI or staging run.

Follow-up: simulation setup now always opens at Step 1, Product & post, retaining
the draft's contents. Sidebar, dashboard, footer, repeated same-page entry and
page reloads are covered. Explicit saved-run URLs still resume the selected run.
The added regression and existing seller journey passed on desktop and mobile
(`--grep "simulation setup always|seller journey"`: **4 passed**); TypeScript and
ESLint passed. The browser suite now contains 12 cases.

Landing-session follow-up: the public header/footer now verify the existing
cookie through `/me`, show the seller's account while signed in, and refresh on
tab focus/visibility changes. Sign-in/registration links return for guests;
network failures offer retry without falsely reporting sign-out. The persistent
HttpOnly cookie's existing seven-day lifetime is unchanged. Desktop/mobile
reload, UI logout, external logout and network recovery checks passed
(`--grep "landing page restores|landing session checks"`: **4 passed**), along
with all 41 unit tests, TypeScript and ESLint. The full suite contains 16 cases.

Workspace navigation follow-up: Sign out is now in the header beside the theme
toggle, with a pending state and retryable failure message. The Settings session
row and sidebar promotional card were removed. Header placement, mobile layout,
failed-logout recovery, cookie revocation and the existing landing/account flow
passed on desktop and mobile (`--grep "workspace header offers|landing page restores"`:
**4 passed**); TypeScript and ESLint passed. The full suite contains 18 cases.
Header screenshots: [desktop](../verification/screenshots/stage4-header-desktop.png)
and [mobile](../verification/screenshots/stage4-header-mobile.png).

Dashboard latency follow-up (2026-12-17): the overview now publishes after
product lists and saved runs complete in parallel. Private photo signing and
post histories finish in the background, with editors gated until their data is
ready. The version response supplies current post content, removing a redundant
request per post. Same-account session checks retain the loaded workspace;
overlapping refreshes coalesce and account/mutation guards remain in place.
All 44 unit tests and the isolated API integration passed. The desktop/mobile
seller and account regression checks passed, plus two held-request latency
checks. In the latter controlled fixture run, the dashboard appeared in 676 ms
(desktop) and 485 ms (mobile) while detail requests were still blocked. These are
local production-build fixture timings, not live Supabase measurements or
guaranteed navigation times. The browser suite now contains 20 cases.

Follow-up frontend changes:

- The running simulation displays the selected personas in a Three.js
  constellation backed by saved evaluation progress. Buyer names and statuses
  remain visible. A completed comment appears on hover or keyboard focus.
  Selecting a buyer opens their details. Automatic rotation pauses during
  interaction and respects reduced motion. An accessible buyer list is
  available if WebGL cannot run. The finished report's illustrative spread
  remains a separate view.
- The public landing page displays Free, Starter, Growth, and Business plans
  in BDT, with Growth marked as recommended. Pricing uses distinct light and
  dark colors. Checkout, subscriptions, and usage limits are outside this
  implementation.

Pre-push verification (2026-12-21) recorded 47 frontend unit tests, 1 isolated
API integration test, 10 targeted backend API tests, and all 26 desktop and
mobile browser cases passing. The Windows runner was stopped during server
cleanup after the last case passed. ESLint and the production build used by
Playwright passed, including TypeScript. See the
[local verification record](../verification/stage4-local-checks.json).

Screenshots from the isolated fixture app:

- [Desktop market](../verification/screenshots/stage4-market-desktop.png)
- [Mobile market](../verification/screenshots/stage4-market-mobile.png)
- [Desktop analytics](../verification/screenshots/stage4-report-desktop.png)
- [Mobile analytics](../verification/screenshots/stage4-report-mobile.png)

The approved [API contract](../API_CONTRACT.md), [generated OpenAPI](../openapi.json)
and [Stage 3 endpoint/error matrix](03-abu-bakar-to-shafayet.md) remain the source
of request/response examples. Frontend calls are in
`frontend/src/lib/api.ts`; authentication remains cookie-based with
`credentials: "include"`. `NEXT_PUBLIC_API_URL` and backend `CORS_ORIGINS`
must refer to the intended environment. No database or AI secrets are added to
frontend configuration. The provided 8192-token / 90-second / labeled-fallback
settings already matched the local and example backend configuration.

## Demo flow

1. Sign in and create a product with a photo.
2. Open the product, analyze its photo, replace it and verify the earlier result
   is labeled as belonging to the previous photo.
3. Add a dated competitor observation with its source in Competitor insights.
   Select it and request market insights.
4. Create a promotional post. Generate drafts for all four platforms, edit one
   and reopen its revision history.
5. Start a simulation, select a size and attach completed photo/market findings.
6. Open Advanced analytics, inspect saved optional findings and download a PDF.
7. Run a fresh simulation with a different count and compare the two reports.
8. Reopen the report and demonstrate that optional-service failures leave it usable.

## Limits and release gate

- Live provider quality, a staging test account, cloud storage and staging
  worker behavior still require the team's shared-environment smoke test.
- Platform variants remain separate resources linked from a report. The frozen
  report schema does not snapshot variants; the UI states this explicitly.
- Analysis/variant pickers show the latest 100 saved entries. Competitor evidence
  and report reactions have explicit pagination. Revision history currently
  shows the latest API page.
- Copy uses the browser clipboard; when it is unavailable, the preview remains
  selectable and the UI explains how to copy manually.
- Browser tests rebuild `.next` for the isolated API. Run `npm run build` again
  before using `npm start` for a regular environment. `npm run dev` uses normal
  local environment settings.
- PDF Bangla shaping/font limitations remain those documented in Stage 3.
- [ ] Record a reviewed PR and green remote CI run.
- [ ] Merge Stage 4 and verify the final build on staging.
- [ ] Confirm live storage/worker/provider behavior and execute the demo above.
- [ ] Obtain whole-team release approval through the existing release workflow.
