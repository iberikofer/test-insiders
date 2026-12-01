# 5. AI Usage & Engineering Ownership — API Contract Drift Checker

> **Purpose:** Documents how AI-assisted tools were used throughout the SDLC, where they provided the most value, and how human engineering judgment maintained full ownership of the system.

---

## 1. Tools Used

- **Antigravity IDE / LLM Coding Assistant:** Used as an interactive pair engineer across problem framing, SRS/design review, TypeScript/Next.js scaffolding, test generation, and debugging.

---

## 2. Where AI Provided the Most Value

1. **Rapid Vertical-Slice Scaffolding:** Turning the finalized SRS (`02-srs.md`) and design (`03-design.md`) directly into working Prisma schemas, Zod validators, Next.js App Router API routes, and accessible Tailwind UI components in one cohesive pass.
2. **Edge-Case Test Generation:** Quickly enumerating unit tests for `inferSchema` and `diffSchemas` (nested objects, union expansion, `null` transitions, empty arrays) and SSRF CIDR range checks (`isPrivateOrLoopbackIp`).
3. **Platform & Accessibility Best Practices:** Applying native `<dialog>` modal patterns, keyboard skip links, and responsive container-query table fallbacks without hand-rolling fragile custom focus traps.

---

## 3. Where Human Judgment & Verification Mattered

AI accelerated implementation, while engineering decisions, scope discipline, and verification remained human-owned:

- **Scope & Anti-Over-Engineering:** Intentionally rejected heavier infrastructure (Dockerized PostgreSQL, Redis/BullMQ workers, full JSON Schema `ajv`) in favor of SQLite + Prisma and a focused 4-variant `SchemaNode` AST suitable for Iteration 1.
- **Security Review:** Verified SSRF protections (`http`/`https` allowlist, private IP blocking, `ALLOW_PRIVATE_NETWORK_TARGETS` env gating), `2 MB` streaming payload limits, `10s` timeouts, and header secret masking (`****<last4>`).
- **Real Bug Discovery via Manual Testing:** Hands-on testing of the running application uncovered issues that automated unit tests missed:
  - A UI state/race issue where **Create Demo Monitor** captured `v2` as Baseline `v1` if the demo target switcher had previously been set to `v2` (fixed by resetting to `v1` and disabling switcher buttons while creating).
  - Intermittent missing rows after monitor creation due to missing `cache: "no-store"` / `force-dynamic` on monitor list fetches and optimistic/error-path refresh handling.
  - React SSR/client hydration mismatches from `.toLocaleString()` (resolved via deterministic UTC formatters in `src/lib/format-date.ts`).
  - Baseline version counter vs. demo preset naming ambiguity and `Re-capture Baseline` duplicate-version behavior (explicitly captured in `04-validation.md` rather than overcoding Iteration 1).
