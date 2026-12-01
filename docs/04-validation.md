# 4. Validation & Retrospective — API Contract Drift Checker

> **Purpose:** Evaluates Iteration 1 against `02-srs.md`, documents real findings uncovered during implementation and manual testing, and captures intentional technical debt and production risks.

---

## 1. What Was Implemented? (SRS Coverage)

| Requirement                                                 | Status              | Notes                                                                                                                      |
| ----------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **FR-1 – FR-3** (Monitor CRUD & validation)                 | **Done**            | Full create/list/detail/edit/delete with Zod validation and cascade deletes.                                               |
| **FR-4 – FR-5** (Baseline capture & promote)                | **Done**            | Transactional baseline versioning (`v1`, `v2`...) with atomic `activeBaselineId` updates.                                  |
| **FR-6 – FR-9** (Inference, diffing, status priority)       | **Done**            | Pure TypeScript `inferSchema` and `diffSchemas` implementing all `BREAKING`, `WARNING`, `NON_BREAKING`, and `ERROR` rules. |
| **FR-10** (Built-in demo target)                            | **Done (Extended)** | Supports both stateless `?version=v1\|v2\|v3` queries and stateful toggling via `POST /api/demo-target`.                   |
| **NFR-1 – NFR-5** (Clarity, setup, bounds, purity, masking) | **Done**            | Local SQLite via Prisma, `10s` timeout, `2 MB` streaming cap, pure `src/domain/`, and masked headers (`****1234`).         |
| **AC-1 – AC-8** (Acceptance criteria)                       | **Verified**        | Covered by 17 automated Vitest tests (unit + integration) and end-to-end manual walkthroughs.                              |

---

## 2. What Changed? (Implementation & Testing Feedback)

Real implementation and hands-on UI testing uncovered several gaps that fed back into the system:

1. **Stateful Demo Switcher (`POST /api/demo-target`):** The initial SRS assumed switching `/api/demo-target?version=v1|v2|v3` via URL edits. Adding `POST /api/demo-target` lets reviewers switch backend responses with one click while keeping the monitor URL unchanged. _(SRS `§6` updated to reflect this endpoint.)_
2. **Demo Monitor Initialization & Race Condition Fix:** Manual testing revealed that clicking **Create Demo Monitor** while the demo switcher was left on `v2` captured `v2` as Baseline `v1`, breaking the expected `v1 → v2` walkthrough. Fixed `DashboardClient` to reset the demo target to `v1` first and disable the `v1 | v2 | v3` controls during setup.
3. **Version Naming Confusion (`Demo v1–v3` vs. `Baseline v1–vN`):** Manual testing highlighted cognitive overlap between the 3 demo payload presets (`v1/v2/v3`) and the monitor's sequential baseline snapshot counter (`v1`, `v2`, `v3`, ...). For example, promoting a check run created from Demo `v2` produces Monitor Baseline `v3`, which does not correspond to Demo `v3`.
4. **SSR / Client Date Hydration Mismatch:** Using `.toLocaleString()` caused React hydration warnings between server UTC/locale and client browser formatting; replaced with deterministic UTC formatters (`src/lib/format-date.ts`).
5. **Derived `BASELINE_READY` Status & Next.js 15.5 Dev Fix:** Added `BASELINE_READY` for monitors that have a baseline but no check runs yet, and disabled `experimental.devtoolSegmentExplorer` in `next.config.ts` to avoid a Next.js 15.5 Windows dev-mode client manifest error.
6. **Duplicate Promote Prevention & Extension Hydration Guard:** Manual UI testing showed that **Accept as New Baseline** remained clickable even after that check run's schema became the active baseline (allowing repeated `v3 → v4 → v5` bumps), and browser extensions like Grammarly injected attributes on `<body>`. Replaced the button with a `Matches active Baseline` badge once schemas match, and added `suppressHydrationWarning` to `<body>`.

---

## 3. What Remains? (Next Iteration)

- **Baseline Deduplication on Re-capture:** Avoid creating redundant baseline versions (`v5 → v6 → v7`) when `Re-capture Baseline` produces a schema whose `canonicalKey` is identical to the active baseline.
- **Clearer Baseline vs. Payload Labels:** Label saved baselines as `Snapshot #1`, `Snapshot #2` (or store optional label/source) so they cannot be confused with API payload versions.
- **Scheduled Polling & Alerting:** Background worker/cron execution with webhook, Slack, or email notifications on `BREAKING_DRIFT` or `ERROR`.
- **Check History Pagination & Header Clearing:** Paginate check runs beyond the latest 25 items and provide an explicit UI control to clear existing custom headers on edit.
- **Dictionary / Map JSON Support:** Option to mark specific object paths as key-value maps (`Record<string, T>`) rather than fixed schemas.

---

## 4. Technical Debt (Intentional Iteration 1 Shortcuts)

- **Append-Only `Re-capture Baseline`:** Intentionally kept simple in Iteration 1 without `canonicalKey` deduplication; repeated clicks on an unchanged endpoint increment the baseline version counter unnecessarily.
- **In-Memory Demo Target State:** `globalForDemo.demoTargetVersion` resets on server restart and is shared globally rather than persisted or scoped per browser session.
- **Shared `/api/demo-target` Route for `GET` & `POST`:** Because `GET /api/demo-target` serves the demo payload while `POST /api/demo-target` acts as the version-switching control endpoint (requiring `{ version: "v1"|"v2"|"v3" }`), manually editing the Demo Monitor to `POST` triggers `HTTP 400 Bad Request` (correctly recorded as `ERROR` by the checker). Moving the control endpoint to `/api/demo-target/version` would keep `POST` demo testing unambiguous.
- **Synchronous Check Execution:** `POST /api/monitors/:id/check` blocks the HTTP request until the target responds (up to `10s`).
- **Headers Stored Unencrypted at Rest:** Custom headers are masked in all read APIs and UI views (`NFR-5`), but stored as plain JSON in SQLite rather than encrypted with an app secret.
- **Fixed `take: 25` History Cap:** Chosen to avoid pagination UI/API complexity in the first slice.

---

## 5. Production Risks

- **Misconfigured SSRF Flag (`ALLOW_PRIVATE_NETWORK_TARGETS`):** Set to `"true"` in `.env.example` so `/api/demo-target` works locally out of the box. Deploying to production without switching it to `"false"` exposes internal VPC services and cloud metadata endpoints (`169.254.169.254`). Furthermore, DNS rebinding between `validateTargetUrl()` and `fetch()` would require socket-level IP pinning in hardened environments.
- **SQLite Write Concurrency:** SQLite's single-writer lock is sufficient for local/single-user use but would become a bottleneck under concurrent scheduled checks; moving Prisma to PostgreSQL is required for multi-instance production.
- **No Authentication or Rate Limiting:** Any caller with network access can create monitors, delete history, or trigger outbound HTTP requests.
- **Secret Exposure via DB Backup:** Because `headersJson` is not encrypted at rest, anyone with filesystem access to `dev.db` can read target API tokens.
- **Dynamic-Key API Payloads:** Endpoints returning arbitrary entity IDs as JSON object keys (`{ "user_123": ... }`) will produce false `MISSING_FIELD` / `ADDED_FIELD` drift on every run.
