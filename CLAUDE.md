# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

The app (`corp-retreat`) is implemented to `ARCHITECTURE.md` across all five phases: foundation/auth/authz, trips & travel, the expense subsystem, exports, and polish. Build (`npm run build`), typecheck, and the 36-test suite all pass. `ARCHITECTURE.md` remains the canonical spec — field names, relations, role tables, and the required patterns below are settled decisions, not suggestions. `ARCHITECTURE.md` §16 lists open implementer decisions deferred to future work.

## What this is

Corporate Retreat: a multi-tenant business-travel app. Employees plan corporate trips, capture expenses (receipt photo → AI OCR pre-fill), route them through manager approval, and let finance export approved spend to Concur/Expensify/QuickBooks/CSV. The expense subsystem is the headline feature.

## Commands

```bash
npm run dev                       # Next.js dev server (Turbopack)
npm test                          # vitest run — all tests
npx vitest run path/to/file.test.ts   # run a single test file
npm run typecheck                 # tsc --noEmit (the only CI gate besides tests)
npm run build                     # prisma generate + next build
npm run db:migrate                # prisma migrate dev
npm run db:seed                   # seed: one org, four users (all roles), a reporting line
npm run db:reset                  # reset + re-migrate (destructive)
```

Dev sign-in (dev-only credentials provider, email-only): `admin@acme.test`, `finance@acme.test`, `manager@acme.test`, `traveler@acme.test` (traveler reports to manager). See `README.md` for full setup incl. a Docker Postgres one-liner.

**Verification loop after any change:** `npm test && npm run typecheck`.

**Turbopack stale-cache recovery** (routine after a Prisma migration, not a bug): kill dev server → delete `.next/` → `npx prisma generate` → `npm run dev`.

## Deploy

Deploy **only** by `git push` to `main` (Vercel GitHub integration deploys committed source). **Never run `vercel --prod`** — it ignores `.gitignore` and uploads local `.env` into production (this broke prod auth on the reference app). Keep `.vercelignore` as a guard.

## Stack (do not substitute)

Next.js App Router (RSC + Server Actions, no REST layer) · Prisma + PostgreSQL · NextAuth v5 (Google OAuth + credentials provider gated to `NODE_ENV=development`) · Anthropic SDK (Haiku for receipt OCR, Sonnet for summaries — **never a frontier model at runtime**) · Vercel Blob for receipt images · Vitest.

Prisma client is a module-level singleton in `src/lib/prisma.ts` using `@prisma/adapter-pg`, guarded against dev hot-reload duplication via a `globalThis` cache.

## Required patterns (non-negotiable — from ARCHITECTURE.md §4)

1. **Server Actions per domain.** All mutations live in `src/lib/actions/*.ts`, one file per domain, each starting with `"use server"`. No REST/route handlers for app mutations (the sole route handler is `api/auth/[...nextauth]`). Every action derives `userId` from the NextAuth session, **never** from client input.
2. **Single authorization point.** `src/lib/authz.ts` exports exactly two functions — `authorizeOrg(userId, orgId, action)` and `authorize(userId, tripId, action)` — and they are the *only* place role permissions are checked. Both are keyed on static role→action maps and deduped per request with React `cache()`. Never inline a role check anywhere else; to add a capability, add an action string to the map. RSC pages must call the gate before querying (reads apply the same visibility rules as mutations).
3. **AI spend is budget-gated per org.** Before any AI call: `assertAiBudget(orgId)` checks `SUM(AiOutput.costCents where orgId) < org.aiBudgetCents`. Insert the `AiOutput` row (QUEUED→RUNNING) *before* calling the API so crashes are visible; then mark READY (with `costCents`, `resultJson`) or FAILED. Gate + client live in `src/lib/ai/client.ts`.
4. **Prisma conventions.** `id String @id @default(cuid())`; `createdAt`/`updatedAt`; `onDelete: Cascade` on child relations (`SetNull` for optional cross-references); `@@index` on every FK and common query path; enums for status/type/role. **All money is integer cents** (`amountCents Int`) — never floats.

## Two-tier authorization (the key structural feature — §5)

- **Tier 1 — Org:** `OrgMember.role ∈ ADMIN | FINANCE | MANAGER | TRAVELER`. `OrgMember.reportsToId` (self-relation) drives expense approval routing.
- **Tier 2 — Trip:** `TripMember.role ∈ ORGANIZER | ATTENDEE`. `authorize()` **first resolves the trip's org and calls into the org tier** — an org ADMIN/FINANCE inherits access to any trip in their org as an implicit ORGANIZER, with no `TripMember` row.
- **Approval routing:** an expense routes to the submitter's `reportsTo` manager; if none, falls back to any MANAGER/FINANCE in the same cost center. Encode routing in one tested function (see §16.7 for the top-manager edge case).
- **Platform admin (`/admin`):** gated by the `ADMIN_EMAILS` env allowlist via `isAdmin()` in `src/lib/admin.ts` — no role column on `User`. Non-admins are **redirected** to `/dashboard`, not shown a 403.

The exact role→action permission tables are in ARCHITECTURE.md §5 — consult them rather than reinventing.

## Key subsystem shapes

- **Expenses (§7):** state machine `DRAFT → SUBMITTED → APPROVED → EXPORTED`, with `REJECTED → SUBMITTED` on resubmit. Every transition goes through authz. Only DRAFT/REJECTED are editable; EXPORTED is terminal. `evaluatePolicy(expense, policy)` is a pure, unit-tested function in `src/lib/policy.ts` that sets `policyFlags` — **policy flags never block submission**, they inform the approver. OCR output is always an editable suggestion; manual entry must always work (degrade gracefully when budget is exhausted or OCR fails).
- **Exports (§8):** pure `Exporter` adapters in `src/lib/exports/` behind one interface + registry (CSV/CONCUR/EXPENSIFY/QUICKBOOKS). `render()` is pure (no I/O, no status changes) so it's fixture-testable. The `runExport` action does the impure work: authz → load APPROVED expenses → `render()` → upload to Blob → create `ExportBatch` → transition to EXPORTED, all in one transaction. Keep the interface clean for the post-v1 `ConcurApiAdapter`.
- **Travel (§9–10):** `Flight`/`Lodging`/`RentalCar` are per-attendee (`userId`) with optional `loyaltyProgramId`. `needsCarSignal(trip)` is a pure, conservative heuristic in `src/lib/rentals.ts` driving a dismissible nudge card (a hint, never a blocker).

## UI conventions

Pages are RSC under `src/app` (route map in ARCHITECTURE.md §13); presentational primitives live in `src/components/ui.tsx`. Server actions return an `ActionResult` (`src/lib/actions/helpers.ts`), so forms invoke them through client wrappers rather than a raw `<form action>` (whose type expects a `void` return): **`ActionForm`** for full field forms, **`InlineForm`** for compact inline controls, **`ActionButton`** for no-form actions (approve/reject/delete/dismiss). The dev-only credentials sign-in, the receipt→OCR capture flow, and the export console are the main client components.

## Environment variables (`.env`, never committed)

`DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_URL` (prod URL set in Vercel env only), `ANTHROPIC_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `ADMIN_EMAILS` (comma-separated), `ORG_AI_BUDGET_CENTS`.

## Out of scope for v1 (do not build — §14/§15)

Direct Concur API push, conference/session management, analytics dashboards, multi-level approval chains, corporate-card feeds, FX conversion. Do **not** port consumer road-trip features from the reference app (itinerary planner, montage/video, photo tagging, social sharing, proximity notifications, check-ins, AI local research). Open implementer decisions are catalogued in §16.

<!-- trellis-dev:begin (managed by Trellis installer — do not edit inside) -->
## Trellis session reporting
This project reports dev activity to Trellis. Maintain `.trellis/report.json`
(schema + examples: `.trellis/README.md`):
- CREATE/OVERWRITE it near the end of any session that changed files — fresh
  each session, never append to the previous session's report.
- Record every bug you FIND or FIX as a bug event with a stable kebab-case
  `key` (reuse the same key when fixing a bug found earlier), a severity
  (critical/high/medium/low), plus test results, version/deploy changes, and
  notable review/security findings or TODOs.
- Set `roadmap` to the whole plan you can see from here — every upcoming step
  in the order you would do them, each with a stable kebab-case `key` and a
  one-line `title`. It REPLACES the stored one, so restate every step that is
  still coming; a step you leave out is a step Trellis treats as no longer
  planned. Omit the field entirely only if you genuinely cannot see what is next.
- Keep `summary` plain-language — the reader is a non-developer.
- A Stop hook sends the file automatically; if asked to write the report
  before stopping, do so immediately, then stop. `/trellis-report` sends on
  demand. Never edit `.trellis/report.mjs`, `config.json`, or this block.
<!-- trellis-dev:end -->
