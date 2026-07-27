# Corporate Retreat (`corp-retreat`)

A business-travel operating system: plan corporate trips, capture and approve expenses with receipt-OCR, and export clean batches to Concur / Expensify / QuickBooks / CSV — with a full audit trail.

Built to the specification in [`ARCHITECTURE.md`](./ARCHITECTURE.md). See [`CLAUDE.md`](./CLAUDE.md) for the required patterns and architecture guide.

## Stack

Next.js 15 (App Router, RSC + Server Actions) · Prisma + PostgreSQL · NextAuth v5 (Google OAuth + dev-only credentials) · Anthropic SDK (Haiku receipt OCR, Sonnet report summaries) · Vercel Blob (receipt images) · Vitest · Tailwind v4.

## Quick start

```bash
npm install
cp .env.example .env          # then fill in the values (see below)
npx prisma migrate dev        # create the schema
npm run db:seed               # one org, four users (all roles), a reporting line
npm run dev                   # http://localhost:3000
```

In development, sign in with the **dev credentials provider** as any seeded user
(email only, no password):

- `admin@acme.test` — org ADMIN
- `finance@acme.test` — FINANCE
- `manager@acme.test` — MANAGER (approves the traveler's expenses)
- `traveler@acme.test` — TRAVELER (reports to the manager)

The dev provider is gated to `NODE_ENV=development` and never enabled in production.

## Environment variables (`.env`, never committed)

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Supabase, Prisma Postgres, Neon, Railway, local Docker…) |
| `AUTH_SECRET` | `npx auth secret` to generate |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth client (production sign-in) |
| `AUTH_URL` | `http://localhost:3000` locally; the prod URL in Vercel env only |
| `ANTHROPIC_API_KEY` | Receipt OCR + report summaries |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token for receipt images |
| `ADMIN_EMAILS` | Comma-separated platform-admin allowlist for `/admin` |
| `ORG_AI_BUDGET_CENTS` | Default per-org AI spend ceiling (default `500`) |

A **local Postgres via Docker** is the fastest way to develop:

```bash
docker run -d --name corp-retreat-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_USER=postgres -e POSTGRES_DB=corp_retreat -p 5432:5432 postgres:16
# DATABASE_URL="postgresql://postgres:postgres@localhost:5432/corp_retreat?schema=public"
```

For production, point `DATABASE_URL` at a managed Postgres (e.g. **Supabase** or
**Prisma Postgres**), and add the Vercel Blob token + Google OAuth + Anthropic
keys as Vercel environment variables.

## Commands

```bash
npm run dev          # dev server (Turbopack)
npm run build        # prisma generate + next build
npm test             # vitest run
npm run typecheck    # tsc --noEmit
npm run db:migrate   # prisma migrate dev
npm run db:seed      # seed script
npm run db:reset     # reset + re-migrate (destructive)
```

**Verification loop:** `npm test && npm run typecheck`.

## Deploy

Deploy **only** by `git push` to `main` (Vercel GitHub integration deploys
committed source). **Never run `vercel --prod`** — it ignores `.gitignore` and
would upload your local `.env` into production. A `.vercelignore` guards against
this as a backstop.

## Architecture at a glance

- **Two-tier authorization** — `src/lib/authz.ts` is the *only* place roles are
  checked, exposing `authorizeOrg()` (org tier) and `authorize()` (trip tier,
  which resolves the org first so ADMIN/FINANCE inherit trip access).
- **Server Actions per domain** — `src/lib/actions/*.ts`, each starting with
  `"use server"`; there is no REST layer (the sole route handler is NextAuth).
- **Expense subsystem** (headline) — receipt → budget-gated Haiku OCR →
  editable pre-fill → policy evaluation → approval state machine → finance export.
- **Pure, unit-tested cores** — `policy.ts`, `rentals.ts` (`needsCarSignal`),
  `approvals.ts` (routing eligibility), and the `exports/` adapters.
- **AI spend is budget-gated per org** — every call records an `AiOutput` row and
  checks the org ceiling first (`src/lib/ai/client.ts`).

## Tests

36 unit tests cover the security- and correctness-critical pure logic: the
authz role maps, policy evaluation, mileage/per-diem math, the rental-car
heuristic, approval routing (including the top-manager fallback), and all four
export adapters. Run with `npm test`.

## Not in v1

Direct Concur API push (file export only), conference/session management,
analytics dashboards, multi-level approval chains, corporate-card feeds, and FX
conversion. See `ARCHITECTURE.md` §14–16 for the full scope boundary and the
open implementer decisions.
