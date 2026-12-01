# 2. Software Requirements Specification (SRS) — API Contract Drift Checker

> **Purpose:** Defines *what* must be built in Iteration 1 and *why*, serving as the contract for implementation, code generation, and acceptance testing.

## 1. Goals & Actors

**Product Goals:**
- Detect structural and type regressions in JSON REST responses even when HTTP status is `200 OK`.
- Report actionable diffs (`path`, `expected`, `actual`, `severity`).
- Run locally with zero external dependencies, including an internal demo target.

**Actors:**
- **Engineer (Primary User):** Manages monitors, captures baselines, runs checks, and promotes intentional changes via UI or API.
- **Target API:** Any HTTP endpoint returning JSON.
- **CI / Script Caller (Optional):** Triggers `POST /api/monitors/:id/check` and consumes the JSON result.

---

## 2. Functional Requirements

### Monitors & Baselines
- **FR-1:** Create a monitor with `name` (1–100 chars), `url` (`http`/`https`), `method` (`GET` | `POST`), optional `headers` map, and optional JSON `requestBody` (only for `POST`).
- **FR-2:** List all monitors with active baseline version, latest check status (`NO_BASELINE`, `BASELINE_READY`, `MATCH`, `NON_BREAKING_DRIFT`, `BREAKING_DRIFT`, `WARNING`, `ERROR`), and last checked time; view full detail for any monitor.
- **FR-3:** Update monitor configuration and delete a monitor (cascading baselines and checks).
- **FR-4:** Capture initial baseline (`version = 1`): fetch target URL, verify valid JSON, infer schema, and set as active baseline.
- **FR-5:** Promote a check run's inferred schema to a new active baseline (`version = previous + 1`), keeping older versions for history.

### Schema Inference & Drift Detection
- **FR-6:** Deterministically infer schema from any JSON payload (`object`, `array`, `string`, `number`, `boolean`, `null`), tracking JSONPath-like keys (`$.user.email`), array element schemas (`$.items[].id`), union element types (`string | number`), and empty arrays (`array<empty>`).
- **FR-7:** Run on-demand drift check against the active baseline via UI or API, storing a `CheckRun` and its `DriftItem` records.
- **FR-8:** Classify differences using the following rules:

| Change Type | Condition | Severity |
| --- | --- | --- |
| `MISSING_FIELD` | Field in baseline is absent in current | `BREAKING` |
| `TYPE_CHANGED` | Incompatible type change (e.g., `number` → `string`, `object` → `array`, root kind change) | `BREAKING` |
| `BECAME_NULL` | Non-null field in baseline is `null` in current | `BREAKING` |
| `EMPTY_ARRAY` | Previously typed array returned `[]` (elements cannot be verified) | `WARNING` |
| `ARRAY_TYPE_EXPANDED` | Array gained a new element type alongside existing ones (`string` → `string \| number`) | `WARNING` |
| `ADDED_FIELD` | New field present in current, absent in baseline | `NON_BREAKING` |
| `NULL_RESOLVED` | `null`-only field in baseline now has a concrete type | `NON_BREAKING` |

- **FR-9:** Derive overall `CheckRun.status` in priority order:
  1. Target fetch/timeout/non-2xx/invalid-JSON/size-limit failure → `ERROR`
  2. Any `BREAKING` item → `BREAKING_DRIFT`
  3. Any `WARNING` item → `WARNING`
  4. Any `NON_BREAKING` item → `NON_BREAKING_DRIFT`
  5. No differences → `MATCH`

### Demo Target
- **FR-10:** Expose `/api/demo-target?version=v1|v2|v3` returning deterministic JSON (`v1` baseline, `v2` breaking + non-breaking changes, `v3` empty array / non-breaking addition) for instant local verification.

---

## 3. Non-Functional Requirements

- **NFR-1 (Clarity):** Every drift item shows JSON path, change type, expected type, actual type, and severity.
- **NFR-2 (Local Setup):** Runs locally in a few documented commands without requiring external DB servers by default.
- **NFR-3 (Bounded Fetches):** Enforce `10,000 ms` timeout and `2 MB` max response size on target requests.
- **NFR-4 (Pure Core Logic):** Schema inference and diffing must be deterministic pure functions decoupled from HTTP/DB.
- **NFR-5 (Secret Masking):** Stored header values are masked in UI and `GET` API responses (never returned raw).

---

## 4. Core Workflow

```mermaid
flowchart LR
    A["Create Monitor"] --> B["Capture Baseline v1"]
    B --> C{"Fetch & Parse JSON"}
    C -- "Fail" --> D["Error (not saved)"]
    C -- "OK" --> E["Save Baseline v1"]
    E --> F["Run Drift Check"]
    F --> G{"Compare vs Baseline"}
    G -- "No diff" --> H["MATCH"]
    G -- "Diff found" --> I["BREAKING / WARNING / NON_BREAKING"]
    I --> J{"Intentional?"}
    J -- "Yes" --> K["Promote to Baseline v2"]
    J -- "No" --> L["Fix API & Re-check"]
```

---

## 5. Data Model

```mermaid
erDiagram
    MONITOR ||--o{ SCHEMA_BASELINE : "versions"
    MONITOR ||--o{ CHECK_RUN : "runs"
    SCHEMA_BASELINE ||--o{ CHECK_RUN : "baseline"
    CHECK_RUN ||--o{ DRIFT_ITEM : "diffs"

    MONITOR {
        string id PK
        string name
        string url
        string method
        string headersJson
        string requestBody
        string activeBaselineId FK
        datetime createdAt
        datetime updatedAt
    }
    SCHEMA_BASELINE {
        string id PK
        string monitorId FK
        int version
        string schemaJson
        datetime createdAt
    }
    CHECK_RUN {
        string id PK
        string monitorId FK
        string baselineId FK
        string status
        int httpStatus
        int durationMs
        string errorMessage
        string inferredSchemaJson
        datetime checkedAt
    }
    DRIFT_ITEM {
        string id PK
        string checkRunId FK
        string path
        string changeType
        string severity
        string expectedType
        string actualType
    }
```

---

## 6. Interfaces & APIs

### REST Endpoints
| Method & Path | Purpose | Key Output |
| --- | --- | --- |
| `GET /api/health` | Health check | `200 { status: "ok" }` |
| `GET /api/monitors` | List monitors with latest status & version | `200 MonitorSummary[]` |
| `POST /api/monitors` | Create monitor | `201 Monitor` |
| `GET /api/monitors/:id` | Monitor detail, active baseline, check history | `200 MonitorDetail` |
| `PATCH /api/monitors/:id` | Update monitor config | `200 Monitor` |
| `DELETE /api/monitors/:id` | Delete monitor & history | `200 { deleted: true }` |
| `POST /api/monitors/:id/baseline` | Fetch target & save baseline | `201 SchemaBaseline` |
| `POST /api/monitors/:id/check` | Run drift check (`400` if no baseline) | `201 CheckRunWithDiffs` |
| `POST /api/monitors/:id/promote` | Promote `{ checkRunId }` to new baseline | `201 SchemaBaseline` |
| `GET /api/demo-target` | Demo JSON endpoint (`?version=v1\|v2\|v3` or active demo state) | `200 JSON` |
| `POST /api/demo-target` | Switch active built-in demo payload (`{ version: "v1"\|"v2"\|"v3" }`) | `200 { version }` |

Errors use `{ "error": { "code": "...", "message": "..." } }`.

### Web UI Views
- **Dashboard (`/`):** Monitor list with status badges, quick `"Run Check"`, `"New Monitor"`, and `"Create Demo Monitor"` button.
- **Monitor Detail (`/monitors/[id]`):** Config (masked headers), active baseline schema view, latest diff report grouped by severity, `"Accept as New Baseline"` action, and check history.

---

## 7. Security, Reliability, Constraints & Assumptions

- **SSRF Protection:** Allow only `http`/`https`; block loopback/private IP ranges by default, with an explicit env flag (`ALLOW_PRIVATE_NETWORK_TARGETS=true`) for local testing/demo. Cap redirects (`<= 3`).
- **Reliability:** Target timeouts (`10s`), non-2xx statuses, `> 2 MB` bodies, or non-JSON responses never crash the server — they persist a `CheckRun` with `status = ERROR` and clear `errorMessage`.
- **Constraints:** Single-workspace local tool (no user auth in Iteration 1); synchronous check execution; JSON payloads only (`object` or `array` root).
- **Assumptions:** Target JSON uses fixed property names rather than arbitrary dynamic IDs as object keys; `requestBody` is ignored/disallowed for `GET`.

---

## 8. Acceptance Criteria

| ID | Criterion |
| --- | --- |
| **AC-1** | Creating a monitor on a valid JSON URL and capturing a baseline saves `Baseline v1`. |
| **AC-2** | Type change (`number` → `string`) or removed field produces `BREAKING_DRIFT` with exact paths and types. |
| **AC-3** | Adding a new field produces `NON_BREAKING_DRIFT` without breaking flags. |
| **AC-4** | Typed array returning `[]` produces `WARNING` (`EMPTY_ARRAY`), not `BREAKING_DRIFT`. |
| **AC-5** | Custom header secrets are masked in all UI views and `GET` API responses. |
| **AC-6** | Invalid URL schemes (`file://`) return `400`; timeouts/non-JSON responses record `CheckRun` as `ERROR`. |
| **AC-7** | Promoting a drift check creates `Baseline v2` atomically; immediate re-check returns `MATCH`. |
| **AC-8** | Following `README.md`, a reviewer can run the app, execute tests, and reproduce drift via `/api/demo-target`. |
