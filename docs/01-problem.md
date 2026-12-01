# 1. Problem Definition — API Contract Drift Checker

> **Purpose:** Defines the core problem, target users, product value, and the intentional scope boundaries for Iteration 1.

## Overview

A lightweight developer tool for detecting unintended structural changes ("drift") in JSON REST API responses between versions or environments, before those changes break client applications.

---

## Problem

In many modern web applications, frontend clients and external consumers depend on REST APIs that evolve rapidly without strict compile-time contracts (unlike GraphQL or gRPC/Protobuf) or rigorously maintained OpenAPI specifications.

When a backend endpoint silently changes its JSON response structure—for example:
- renaming or removing a field (`isActive` → `active`),
- changing a field's data type (`id: 42` → `id: "42"`),
- returning `null` for a previously non-nullable field,
- changing an array of primitives into an array of objects,

the API still returns `200 OK`, so traditional uptime monitors report everything as healthy. However, consuming applications fail at runtime with broken UI states or `TypeError` exceptions, and teams often discover the mismatch only after users report bugs.

---

## Users

- **Frontend and Fullstack Engineers** who integrate with evolving internal or third-party REST APIs and want early warning when payload structures change.
- **Backend Engineers and QA Engineers** who want a quick sanity check that a change in staging or local development did not introduce breaking contract regressions.

---

## Value

- **Catches silent breaking changes early:** distinguishes between safe additions and breaking structural changes rather than only checking HTTP status codes.
- **Human-readable diagnostics:** pinpoints the exact JSON path (e.g., `$.user.profile.age: number → string`) instead of forcing developers to manually diff raw payloads.
- **Zero-ceremony adoption:** works directly against any live JSON endpoint without requiring teams to write or maintain OpenAPI/Swagger specs first.

---

## Scope (First Iteration / MVP)

The first iteration focuses on delivering a complete, working vertical slice for monitoring and comparing JSON response contracts:

1. **Monitor Management:** Create, view, edit, and delete monitored HTTP endpoints (name, URL, HTTP method, optional request headers).
2. **Baseline Schema Inference:** Fetch a live JSON response from a target endpoint, automatically infer a typed structural schema (primitives, nested objects, arrays, `null`), and save it as the active baseline.
3. **On-Demand Drift Check:** Trigger a check against a monitor via UI or API, infer the current response schema, and compare it against the active baseline.
4. **Change Classification & Diff Report:** Classify detected differences into clear severity levels:
   - **Breaking:** removed field, incompatible type change, unexpected `null`, container mismatch (object vs. array).
   - **Non-breaking:** newly added field.
   - **Warning / Uncertain:** cases where structure cannot be fully verified (e.g., an array became empty `[]`).
5. **Check History & Baseline Promotion:** Store check results over time and allow the user to explicitly accept an intentional API change as the new baseline version.
6. **Built-in Demo Target:** Provide an internal demo API endpoint (`/api/demo-target`) that can switch between v1 and v2 payloads so the workflow can be tested locally in seconds without external dependencies.

---

## Non-goals (Intentionally Deferred)

To keep the first iteration focused, maintainable, and testable, the following are intentionally **out of scope** for now:

- **Scheduled background polling / job queues:** Checks are triggered on-demand (UI button or API call) rather than via a distributed cron scheduler.
- **External alerting channels:** No Slack, Discord, Email, or PagerDuty notifications.
- **Authentication, RBAC, and multi-tenancy:** Designed as a single-workspace tool for local or internal team use.
- **Complex target auth flows:** Static headers (e.g., API keys / bearer tokens) may be supported, but not OAuth2 login or token-refresh flows.
- **OpenAPI / Swagger / GraphQL import or SDK code generation:** Schema inference from live JSON responses is the sole input mechanism.
- **Raw payload archiving or performance benchmarking:** Only structural schemas and drift metadata are tracked, not full historical payloads or latency SLAs.
