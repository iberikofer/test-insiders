# 3. Architecture & Design Document — API Contract Drift Checker

> **Purpose:** Defines *how* Iteration 1 will be built, the module boundaries, and the engineering trade-offs behind key choices—intentionally avoiding over-engineering while keeping the codebase clean and extensible.

---

## 1. High-Level Architecture & Boundaries

The application is structured as a **layered modular monolith** inside a single Next.js (App Router) codebase. Business logic is strictly decoupled from Next.js HTTP handlers and database access:

```mermaid
flowchart LR
    UI["Web UI (React / Tailwind)"] --> API["Next.js Route Handlers (Zod validation)"]
    API --> SVC["Application Services (monitorService, checkService)"]
    SVC --> DOM["Pure Domain Core (schema-infer, schema-diff)"]
    SVC --> FETCH["Safe Target Fetcher (SSRF guard, timeout, 2MB cap)"]
    SVC --> REPO["Prisma ORM (SQLite)"]
```

### Planned Project Structure
```text
src/
├── domain/          # Pure TS functions: schema inference, schema diffing, types (no I/O)
├── services/        # Use-case orchestration: monitors, baseline capture, check runs, promote
├── lib/             # Cross-cutting helpers: SSRF guard, safe fetch, header masking, logger, errors
├── app/
│   ├── api/         # Thin HTTP route handlers (Zod validation -> service call -> JSON response)
│   └── ...          # App Router pages & Tailwind UI components
prisma/
└── schema.prisma    # SQLite schema & migrations
tests/
├── unit/            # Pure tests for domain logic, SSRF guard, masking
└── integration/     # Service/API tests against an isolated SQLite test DB
```

---

## 2. Technology Stack

| Layer | Choice | Role |
| --- | --- | --- |
| **Framework & Language** | Next.js (App Router) + TypeScript (`strict`) | Fullstack UI + REST API with shared end-to-end types |
| **Styling** | Tailwind CSS | Fast, consistent UI without component-library overhead |
| **Persistence** | SQLite + Prisma ORM | Zero-config relational storage + atomic transactions |
| **Validation** | Zod | Runtime validation for API inputs and monitor configs |
| **Testing** | Vitest | Fast unit and integration test runner for TypeScript |

---

## 3. Core Contracts & Schema Representation

### 3.1 Internal `SchemaNode` AST (`src/domain/types.ts`)
Instead of storing raw sample JSON, `inferSchema(value)` produces a compact recursive tree:

```ts
export type SchemaNode =
  | { kind: "primitive"; type: "string" | "number" | "boolean" | "null" }
  | { kind: "object"; properties: Record<string, SchemaNode> }
  | { kind: "array"; element: SchemaNode | null } // null represents [] (empty array)
  | { kind: "union"; variants: SchemaNode[] };     // e.g. mixed types in an array or nullable elements
```

- **Inference:** Traverses JSON recursively; merges schemas across all items of an array into a normalized `element` node (producing `union` if mixed types appear, or `element: null` for `[]`).
- **Diffing:** `diffSchemas(baseline, current, path = "$")` walks both trees deterministically and emits `DriftItem[]` matching the rules in `02-srs.md` (`FR-8`), then derives `CheckRun.status` (`FR-9`).

### 3.2 API & Error Contract
- Every Route Handler validates body/params via **Zod**, delegates to `src/services/`, and catches typed `AppError` instances (`ValidationError`, `NotFoundError`, `ConflictError`) to return the uniform envelope:
  `{ "error": { "code": "...", "message": "..." } }`.
- Read endpoints pass all monitor configs through `maskHeaders()` before serialization (`NFR-5`).

---

## 4. Persistence Model & Transactions

- **Tables:** `Monitor`, `SchemaBaseline`, `CheckRun`, `DriftItem` (matching `02-srs.md` §5), stored in SQLite via Prisma.
- **Schemas as JSON strings:** `SchemaBaseline.schemaJson` and `CheckRun.inferredSchemaJson` store serialized `SchemaNode` trees, while `DriftItem` rows are normalized so check diffs can be queried or summarized directly.
- **Atomicity:** Capturing or promoting a baseline runs inside `prisma.$transaction(...)` to compute `nextVersion = maxVersion + 1`, insert the new `SchemaBaseline`, and update `Monitor.activeBaselineId` atomically.
- **Cascades:** Deleting a `Monitor` cascades to its baselines, check runs, and drift items via Prisma `onDelete: Cascade`.

---

## 5. Security, Observability & Scalability

- **Security Model:**
  - **SSRF Guard (`src/lib/ssrf.ts`):** Rejects non-`http(s)` URLs. Resolves target hostname via DNS and blocks private/loopback/link-local IPs by default. Local development/demo targets (`localhost` / `127.0.0.1`) are allowed only when `ALLOW_PRIVATE_NETWORK_TARGETS=true` is explicitly set in `.env`. Redirects are disabled or manually validated per hop (`<= 3`).
  - **Safe Fetcher (`src/lib/safe-fetch.ts`):** Enforces `10,000 ms` `AbortController` timeout and reads the response stream chunk-by-chunk, aborting immediately if bytes exceed `2 MB`.
  - **Secret Hygiene:** Header values are masked (`****<last4>`) in all API `GET` responses and UI views; custom headers are never logged.
- **Observability:**
  - Lightweight structured JSON logger (`timestamp`, `level`, `event`, `monitorId`, `checkRunId`, `durationMs`, `status`).
  - `GET /api/health` verifies database connectivity (`SELECT 1`) in addition to process liveness.
- **Scalability Considerations:**
  - **Current Bottlenecks:** SQLite single-writer lock and synchronous HTTP check execution inside the request lifecycle.
  - **Evolution Path:** Because `src/domain/` and `src/services/` have no Next.js coupling, scaling later requires minimal rewrite: switch Prisma provider from `sqlite` to `postgresql` and enqueue `checkService.runCheck(monitorId)` in a background worker (e.g., BullMQ/Cloud Tasks) for scheduled checks.

---

## 6. Testing & Run Strategy

- **Testing Pyramid:**
  - **Unit Tests (`tests/unit/`):** Thorough coverage of `inferSchema` (nested objects, arrays, empty arrays, mixed element unions), `diffSchemas` (every `BREAKING`, `WARNING`, `NON_BREAKING` rule and status priority), `ssrf.ts` (private IPs, bad schemes), and `maskHeaders`.
  - **Integration Tests (`tests/integration/`):** Exercise `monitorService` and `checkService` against a temporary SQLite database with mocked `fetch` responses (matching `AC-1`–`AC-7`), verifying transactions and persistence end-to-end.
- **Local Run Approach:** Zero external services required. `npm install` → `npx prisma migrate dev` → `npm run dev`.

---

## 7. Key Engineering Decisions & Trade-offs

| Decision | Alternatives Considered | Why Chosen & Trade-off |
| --- | --- | --- |
| **Next.js App Router Monolith** | Separate Express backend + React Vite SPA | Single project, shared TypeScript contracts without codegen, one command to run for reviewers. **Trade-off:** UI and API share one process; mitigated by keeping `domain/` and `services/` strictly separated from `app/`. |
| **SQLite + Prisma ORM** | PostgreSQL in Docker, MongoDB, raw JSON files | Zero setup friction (no external DB daemon needed), full ACID transactions for baseline versioning, and trivial future migration to PostgreSQL via Prisma. **Trade-off:** Not suited for multi-instance horizontal scaling with high write concurrency. |
| **Custom `SchemaNode` AST** | Full JSON Schema Draft 2020-12 + `ajv` | A focused 4-variant AST makes structural tree-diffing and human-readable path messages straightforward and predictable without complex `$ref`/`allOf` edge cases. **Trade-off:** Doesn't emit standard JSON Schema out of the box (an exporter can be added later). |
| **Synchronous Checks in Iteration 1** | Background queue (Redis + BullMQ) + cron worker | Keeps Iteration 1 free of Redis/worker infrastructure while fulfilling on-demand checks cleanly. **Trade-off:** HTTP check requests block up to the `10s` target timeout. |
| **Env-Gated Local Targets (`ALLOW_PRIVATE_NETWORK_TARGETS`)** | Always allow `localhost` or always block `localhost` | Prevents SSRF by default in production-like setups while letting reviewers test `/api/demo-target` locally out of the box via `.env.example`. **Trade-off:** Requires explicit env configuration when deploying to production. |

