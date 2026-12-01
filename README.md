# API Contract Drift Checker

A lightweight developer tool for capturing structural JSON response baselines and detecting breaking contract changes ("drift") in REST APIs—before those silent changes break client applications.

## Documentation

This repository follows a full Software Development Life Cycle (SDLC) flow:

1. [Problem Definition](docs/01-problem.md) — Problem statement, target users, value, MVP scope, and non-goals
2. [Software Requirements Specification (SRS)](docs/02-srs.md) — Functional/non-functional requirements, classification rules, data model, APIs, security, and acceptance criteria
3. [Architecture & Design](docs/03-design.md) — Layered modular monolith, schema AST, persistence, security model, and engineering trade-offs
4. [Validation & Retrospective](docs/04-validation.md) — SRS coverage, implementation feedback, technical debt, and production risks
5. [AI Usage & Ownership](docs/05-ai-usage.md) — How AI tools were leveraged alongside human engineering judgment

---

## Tech Stack

- **Framework:** Next.js (App Router) + TypeScript (`strict`)
- **UI:** React + Tailwind CSS
- **Database:** SQLite + Prisma ORM
- **Validation:** Zod
- **Testing:** Vitest

---

## Prerequisites

- **Node.js** `20+` (tested on Node `24.x`)
- **npm** `10+`

No external database server or Docker container is required for local execution.

---

## Setup & Run

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` (already set up with defaults for local SQLite and local demo targets):

   ```bash
   cp .env.example .env
   ```

   > **Note:** `ALLOW_PRIVATE_NETWORK_TARGETS="true"` allows testing against local endpoints such as `http://localhost:3000/api/demo-target`. Set this to `"false"` in production environments to enforce strict SSRF protection against private/loopback IP ranges.

3. **Initialize the SQLite database:**

   ```bash
   npx prisma migrate dev
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Running Tests & Verification

```bash
# Run unit and integration tests
npm test

# Type-check TypeScript
npm run lint

# Build for production
npm run build
```

---

## Quick 30-Second Walkthrough (Built-in Demo Target)

You do not need an external API to test drift detection:

1. Open [http://localhost:3000](http://localhost:3000).
2. Click **Create Demo Monitor** (creates a monitor pointing to `/api/demo-target` and captures **Baseline v1**).
3. In the **Built-in Demo Target** bar, switch the active payload version from **`v1`** to **`v2`**.
4. Click **Run Check** on the monitor row, then open **Details** to inspect the detected drift (`BREAKING_DRIFT` for `$.user.id` type change, `$.user.email` removal, and `$.orders[].total` becoming `null`, plus `NON_BREAKING` addition `$.user.contactEmail`).
5. Click **Accept as New Baseline** to promote the check to **Baseline v2**, then run **Run Check** again to confirm **`MATCH`**.
6. _(Optional)_ To observe a standalone **`WARNING`** (`EMPTY_ARRAY`) status, switch the demo target back to **`v1`**, click **Re-capture Baseline** in **Details**, then switch to **`v3`** and run **Run Check** (shows `WARNING` when `$.roles` returns `[]`).

### API Example (`curl`)

```bash
# Health check
curl http://localhost:3000/api/health

# Create a monitor
curl -X POST http://localhost:3000/api/monitors \
  -H "Content-Type: application/json" \
  -d '{"name":"Demo v1","url":"http://localhost:3000/api/demo-target?version=v1","method":"GET"}'

# Capture baseline (replace <MONITOR_ID>)
curl -X POST http://localhost:3000/api/monitors/<MONITOR_ID>/baseline

# Run drift check
curl -X POST http://localhost:3000/api/monitors/<MONITOR_ID>/check
```
