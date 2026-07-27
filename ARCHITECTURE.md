# Corporate Retreat

**A business-travel operating system: plan corporate trips, capture and approve expenses, and export clean data to your accounting stack.**

---

## 1. Product overview & target user

Corporate Retreat is a multi-tenant web app for companies whose employees travel for work. It is the corporate sibling of a consumer road-trip planner, rebuilt around business workflows:

- **Travelers** plan and attend business trips, conferences, trade shows, and team retreats. They track their flights, lodging, and rental cars, accrue loyalty points, and capture expenses on the go (snap a receipt photo, AI pre-fills the form).
- **Managers** approve or reject their direct reports' submitted expenses from an approvals queue.
- **Finance** reviews approved spend, enforces lightweight expense policy, and exports batches to Concur, Expensify, QuickBooks, or generic CSV.
- **Org admins** manage members, roles, reporting lines, and cost centers.

The headline feature is the **expense subsystem**: receipt-OCR capture → policy check → manager approval → finance export, all inside one app, with a full audit trail.

**Non-goals for v1**: direct API integration with Concur (file export only), conference session/agenda management, analytics dashboards, and multi-level approval chains. See §14 and §16.

---

## 2. Tech stack & why

This stack is a **deliberate, settled decision** carried over from a proven reference application. Do not substitute components.

| Layer | Choice | Rationale |
|---|---|---|
| Framework | **Next.js App Router** (React Server Components, Turbopack dev) | Server-first rendering; Server Actions replace a REST layer entirely |
| ORM / DB | **Prisma + PostgreSQL** (single DB acceptable for dev + prod) | Typed schema, migrations, mature Postgres support |
| Auth | **NextAuth v5 (Auth.js beta)** — Google OAuth + dev-only credentials provider | Proven in the reference app; credentials provider gated to `NODE_ENV=development` |
| AI | **Anthropic SDK** — Claude Haiku (vision receipt OCR), Claude Sonnet (report summaries) | Cheap high-volume tier + quality tier; never a frontier model at runtime |
| File storage | **Vercel Blob** for receipt images | Same upload infrastructure pattern as the reference app's photos, repurposed |
| Tests | **Vitest** (`npx vitest run`) | Fast, ESM-native |
| Typecheck | `tsc --noEmit` | The only additional CI gate besides tests |
| Deploy | **Vercel via `git push` to `main`** | The GitHub integration deploys committed source only. **Never deploy with the `vercel --prod` CLI** — it does not respect `.gitignore` and will upload local `.env` into production (this exact incident broke prod auth on the reference app). Keep a `.vercelignore` in the repo as a belt-and-suspenders guard. |

**Known operational gotcha (inherited)**: Turbopack can serve stale route caches after a Prisma migration. Recovery: kill the dev server, delete `.next/`, run `npx prisma generate`, restart `npm run dev`. Treat this as routine, not a bug to chase.

---

## 3. Getting started

### Environment variables (`.env`, never committed)

```bash
DATABASE_URL="postgresql://..."        # Postgres connection string (Railway/Neon/etc.)
AUTH_SECRET="..."                      # `npx auth secret` to generate
AUTH_GOOGLE_ID="..."                   # Google OAuth client ID
AUTH_GOOGLE_SECRET="..."               # Google OAuth client secret
AUTH_URL="http://localhost:3000"       # set to prod URL in Vercel env, NOT in committed files
ANTHROPIC_API_KEY="sk-ant-..."         # receipt OCR + summaries
BLOB_READ_WRITE_TOKEN="vercel_blob_..."# receipt image storage
ADMIN_EMAILS="ops@example.com"         # comma-separated platform-admin allowlist (see §5)
ORG_AI_BUDGET_CENTS="500"              # default per-org AI budget, overridable per org later
```

### Setup

```bash
npx create-next-app@latest corporate-retreat --app --ts --src-dir
cd corporate-retreat
npm install prisma @prisma/client @prisma/adapter-pg pg next-auth@beta @anthropic-ai/sdk @vercel/blob
npx prisma init
# ... author schema.prisma per §6 ...
npx prisma migrate dev --name init
npx prisma generate
npm run dev
```

Instantiate the Prisma client once in `src/lib/prisma.ts` using `@prisma/adapter-pg`, exported as a module-level singleton (guard against dev hot-reload duplication with a `globalThis` cache).

Verification loop during development: `npx vitest run && npx tsc --noEmit`.

---

## 4. Architecture principles (REQUIRED patterns)

These are rules, not suggestions. They come from the reference app and every implementer must follow them.

1. **Server Actions per domain.** All mutations live in `src/lib/actions/*.ts`, one file per domain, each file starting with `"use server"`. There is no REST/route-handler API layer for app mutations. Every action that touches an org or trip **begins** with an authz gate (rule 2).
2. **Single authorization enforcement point.** `src/lib/authz.ts` exports exactly two functions — `authorizeOrg(userId, orgId, action)` and `authorize(userId, tripId, action)` — and they are the *only* places role permissions are checked. Each is keyed on a static role→allowed-actions map and deduped per request with React `cache()`. **Never inline a role check anywhere else.** If a new capability is needed, add an action string to the map.
3. **AI spend is budget-gated.** Every AI call records an `AiOutput` row (`status` QUEUED → RUNNING → READY/FAILED, plus `model` and `costCents`). Before any AI call, the caller checks `sum(AiOutput.costCents where orgId = X) < ORG_AI_BUDGET_CENTS`. Haiku for high-volume tasks (receipt OCR), Sonnet for the few quality-sensitive ones (report summaries). No frontier models at runtime, ever.
4. **Prisma conventions.** `id String @id @default(cuid())`; `createdAt DateTime @default(now())`; `updatedAt DateTime @updatedAt`; `onDelete: Cascade` on child relations; `@@index` on every foreign key and common query path; enums for status/type/role fields; **all money stored as integer cents** (`amountCents Int`), never floats.
5. **Deploy by git push only** (see §2).

---

## 5. Two-tier authorization model

This is the key structural difference from the reference app, which had only a trip tier. Corporate Retreat is multi-tenant: `Organization` is the top-level entity, and trips belong to orgs.

### Tier 1 — Organization (`authorizeOrg(userId, orgId, action)`)

`OrgMember.role` is one of `ADMIN | FINANCE | MANAGER | TRAVELER`. Each `OrgMember` also has an optional `reportsToId` self-relation pointing at their manager (another `OrgMember` in the same org) — this drives expense approval routing.

| Org action | ADMIN | FINANCE | MANAGER | TRAVELER |
|---|:-:|:-:|:-:|:-:|
| `view_org` | ✅ | ✅ | ✅ | ✅ |
| `manage_members` (invite/remove, set roles, set reportsTo) | ✅ | — | — | — |
| `manage_cost_centers` | ✅ | ✅ | — | — |
| `manage_policy` (edit `ExpensePolicy`) | ✅ | ✅ | — | — |
| `create_trip` | ✅ | ✅ | ✅ | ✅ |
| `view_all_trips` | ✅ | ✅ | — | — |
| `view_all_expenses` | ✅ | ✅ | — | — |
| `approve_expenses` (for direct reports / cost center) | ✅ | ✅ | ✅ | — |
| `export_expenses` | ✅ | ✅ | — | — |
| `manage_org_settings` (AI budget, delete org) | ✅ | — | — | — |

### Tier 2 — Trip (`authorize(userId, tripId, action)`)

`TripMember.role` is `ORGANIZER | ATTENDEE`. **Crucially, `authorize()` first resolves the trip's org and calls into the org tier**: an org `ADMIN` or `FINANCE` inherits access to *any* trip in their org (treated as an implicit ORGANIZER for view/manage purposes) even without a `TripMember` row.

| Trip action | ORGANIZER | ATTENDEE | org ADMIN/FINANCE (inherited) |
|---|:-:|:-:|:-:|
| `view_trip` | ✅ | ✅ | ✅ |
| `edit_trip` (dates, venue, budget, cost center) | ✅ | — | ✅ |
| `manage_attendees` | ✅ | — | ✅ |
| `add_booking` (flight/lodging/rental for self) | ✅ | ✅ | ✅ |
| `submit_expense` | ✅ | ✅ | ✅ |
| `delete_trip` | ✅ | — | ✅ (ADMIN only) |

### Implementation sketch

```ts
// src/lib/authz.ts — the ONLY permission enforcement point
export type OrgAction = "view_org" | "manage_members" | /* ... */ "export_expenses";
export type TripAction = "view_trip" | "edit_trip" | /* ... */ "delete_trip";

const ORG_ROLE_ACTIONS: Record<OrgRole, OrgAction[]> = { /* table above */ };
const TRIP_ROLE_ACTIONS: Record<TripRole, TripAction[]> = { /* table above */ };

// Deduped per request; throws AuthzError on failure, returns membership on success.
export const authorizeOrg = cache(async (userId: string, orgId: string, action: OrgAction) => { ... });

export const authorize = cache(async (userId: string, tripId: string, action: TripAction) => {
  const trip = await prisma.trip.findUniqueOrThrow({ where: { id: tripId }, select: { orgId: true } });
  // Org ADMIN/FINANCE inherit trip access; otherwise require a TripMember row + role map lookup.
  ...
});
```

### Cost centers & approval routing

`CostCenter` (a.k.a. department) is an org-scoped entity. Trips and expenses each tag to one for roll-up reporting. **Expense approval routing**: an expense routes to the submitter's `OrgMember.reportsTo` manager; if the submitter has no manager set, it falls back to any `MANAGER` or `FINANCE` member in the same cost center (any of them may action it).

### Platform admin (`/admin`)

Separate from org roles: a comma-separated `ADMIN_EMAILS` env allowlist checked by `isAdmin()` in `src/lib/admin.ts` gates a platform-level `/admin` route (org list, AI spend across orgs). No role column on `User` — the env var is the entire model. Non-admins are redirected to `/dashboard` rather than shown a 403 (doesn't confirm the route exists).

---

## 6. Prisma schema sketch

A full sketch — implementers should treat field names and relations as canonical, and may add fields as needed while keeping conventions (§4.4).

```prisma
// ---------- Auth (standard NextAuth v5 models) ----------
model User {
  id            String   @id @default(cuid())
  name          String?
  email         String?  @unique
  emailVerified DateTime?
  image         String?
  accounts      Account[]
  sessions      Session[]
  orgMembers    OrgMember[]
  tripMembers   TripMember[]
  expenses      Expense[]
  loyaltyAccounts UserLoyaltyAccount[]
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}
// Account, Session, VerificationToken: standard Auth.js Prisma adapter shapes.

// ---------- Org tier ----------
model Organization {
  id            String   @id @default(cuid())
  name          String
  aiBudgetCents Int      @default(500)          // per-org AI spend ceiling
  members       OrgMember[]
  costCenters   CostCenter[]
  trips         Trip[]
  policies      ExpensePolicy[]
  exportBatches ExportBatch[]
  aiOutputs     AiOutput[]
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}

enum OrgRole { ADMIN FINANCE MANAGER TRAVELER }

model OrgMember {
  id           String   @id @default(cuid())
  orgId        String
  org          Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  userId       String
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  role         OrgRole  @default(TRAVELER)
  reportsToId  String?                           // self-relation: this member's manager
  reportsTo    OrgMember?  @relation("Reporting", fields: [reportsToId], references: [id], onDelete: SetNull)
  reports      OrgMember[] @relation("Reporting")
  costCenterId String?
  costCenter   CostCenter? @relation(fields: [costCenterId], references: [id], onDelete: SetNull)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  @@unique([orgId, userId])
  @@index([orgId])
  @@index([userId])
  @@index([reportsToId])
  @@index([costCenterId])
}

model CostCenter {
  id        String   @id @default(cuid())
  orgId     String
  org       Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  name      String
  code      String                                // e.g. "ENG-100", used in exports
  members   OrgMember[]
  trips     Trip[]
  expenses  Expense[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([orgId, code])
  @@index([orgId])
}

// ---------- Trip tier ----------
enum TripType { BUSINESS_TRIP CONFERENCE TRADE_SHOW TEAM_RETREAT }
enum TripRole { ORGANIZER ATTENDEE }

model Trip {
  id               String   @id @default(cuid())
  orgId            String
  org              Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  name             String
  type             TripType @default(BUSINESS_TRIP)
  startDate        DateTime
  endDate          DateTime
  destination      String
  venueName        String?                        // conference center / office
  venueAddress     String?
  eventName        String?                        // "AWS re:Invent 2026"
  registrationConf String?                        // registration confirmation code
  boothNumber      String?                        // trade shows
  budgetCents      Int?
  costCenterId     String?
  costCenter       CostCenter? @relation(fields: [costCenterId], references: [id], onDelete: SetNull)
  members          TripMember[]
  flights          Flight[]
  lodgings         Lodging[]
  rentalCars       RentalCar[]
  expenses         Expense[]
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([orgId])
  @@index([costCenterId])
}

model TripMember {
  id        String   @id @default(cuid())
  tripId    String
  trip      Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  role      TripRole @default(ATTENDEE)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([tripId, userId])
  @@index([tripId])
  @@index([userId])
}

// ---------- Expenses ----------
enum ExpenseStatus { DRAFT SUBMITTED APPROVED REJECTED EXPORTED }
enum ExpenseCategory { AIRFARE LODGING MEALS GROUND_TRANSPORT RENTAL_CAR FUEL
                       REGISTRATION MILEAGE PER_DIEM ENTERTAINMENT SUPPLIES OTHER }

model Expense {
  id            String   @id @default(cuid())
  tripId        String
  trip          Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  userId        String                            // submitter
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  costCenterId  String?
  costCenter    CostCenter? @relation(fields: [costCenterId], references: [id], onDelete: SetNull)
  category      ExpenseCategory
  vendor        String
  amountCents   Int                               // in `currency` units
  currency      String   @default("USD")          // ISO 4217
  spentAt       DateTime
  description   String?
  receiptId     String?  @unique
  receipt       Receipt? @relation(fields: [receiptId], references: [id], onDelete: SetNull)
  mileage       Float?                            // miles, for MILEAGE category
  perDiemDay    DateTime?                         // date covered, for PER_DIEM category
  status        ExpenseStatus @default(DRAFT)
  policyFlags   String[]                          // e.g. ["RECEIPT_REQUIRED_MISSING", "LODGING_OVER_MAX"]
  approverId    String?                           // OrgMember id who approved/rejected
  approvedAt    DateTime?
  rejectionNote String?
  exportBatchId String?
  exportBatch   ExportBatch? @relation(fields: [exportBatchId], references: [id], onDelete: SetNull)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@index([tripId])
  @@index([userId])
  @@index([costCenterId])
  @@index([status])
  @@index([exportBatchId])
}

model Receipt {
  id          String   @id @default(cuid())
  blobUrl     String                              // Vercel Blob URL of the image
  contentType String
  ocrOutputId String?                             // AiOutput id of the OCR run, if any
  expense     Expense?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model ExpensePolicy {
  id                        String  @id @default(cuid())
  orgId                     String
  org                       Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  receiptRequiredOverCents  Int     @default(2500)   // receipts required above $25
  perDiemRateCents          Int     @default(7500)   // daily meal per-diem
  maxNightlyLodgingCents    Int     @default(30000)
  mileageRateCentsPerMile   Int     @default(67)     // IRS-style rate, cents/mile
  createdAt                 DateTime @default(now())
  updatedAt                 DateTime @updatedAt
  @@unique([orgId])                                  // one policy per org (v1)
}

// ---------- Export ----------
enum ExportFormat { CSV CONCUR EXPENSIFY QUICKBOOKS }

model ExportBatch {
  id          String   @id @default(cuid())
  orgId       String
  org         Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  actorId     String                               // userId who ran the export
  format      ExportFormat
  blobUrl     String                               // generated file in Blob storage
  expenses    Expense[]                            // expenses included (now status EXPORTED)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  @@index([orgId])
}

// ---------- Travel bookings ----------
model Flight {
  id               String   @id @default(cuid())
  tripId           String
  trip             Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  userId           String                          // whose booking
  airline          String
  flightNumber     String
  departAirport    String                          // IATA
  arriveAirport    String
  departAt         DateTime
  arriveAt         DateTime
  confirmationCode String?
  costCents        Int?
  loyaltyProgramId String?
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([tripId])
  @@index([userId])
}

model Lodging {
  id               String   @id @default(cuid())
  tripId           String
  trip             Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  userId           String
  name             String
  address          String?
  checkIn          DateTime
  checkOut         DateTime
  confirmationCode String?
  nightlyRateCents Int?
  totalCostCents   Int?
  loyaltyProgramId String?
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([tripId])
  @@index([userId])
}

model RentalCar {
  id               String   @id @default(cuid())
  tripId           String
  trip             Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  userId           String
  vendor           String                          // "Hertz"
  pickupAt         DateTime
  dropoffAt        DateTime
  pickupLocation   String
  dropoffLocation  String?
  confirmationCode String?
  costCents        Int?
  loyaltyProgramId String?
  expenseId        String?                         // auto-created linked Expense, if any
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([tripId])
  @@index([userId])
}

// ---------- Loyalty ----------
enum LoyaltyKind { AIRLINE HOTEL RENTAL_CAR }

model LoyaltyProgram {
  id        String      @id @default(cuid())
  name      String                                 // "United MileagePlus"
  kind      LoyaltyKind
  accounts  UserLoyaltyAccount[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model UserLoyaltyAccount {
  id            String   @id @default(cuid())
  userId        String
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  programId     String
  program       LoyaltyProgram @relation(fields: [programId], references: [id], onDelete: Cascade)
  memberNumber  String
  statusTier    String?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@unique([userId, programId])
  @@index([userId])
}

// ---------- AI spend ledger ----------
enum AiOutputStatus { QUEUED RUNNING READY FAILED }

model AiOutput {
  id         String         @id @default(cuid())
  orgId      String
  org        Organization   @relation(fields: [orgId], references: [id], onDelete: Cascade)
  kind       String                                // "receipt_ocr" | "report_summary"
  model      String                                // model id used
  status     AiOutputStatus @default(QUEUED)
  costCents  Int            @default(0)
  inputRef   String?                               // e.g. Receipt id
  resultJson Json?
  error      String?
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt
  @@index([orgId])
  @@index([orgId, status])
}
```

---

## 7. Expense subsystem (headline feature)

### Capture flow

1. **Receipt snap**: user uploads a photo (mobile-first UI). Server action stores it in Vercel Blob → creates a `Receipt` row.
2. **OCR**: `runReceiptOcr(receiptId)` checks the org AI budget (§11), inserts an `AiOutput` row (`kind: "receipt_ocr"`, status QUEUED→RUNNING), then calls **Claude Haiku with vision** on the image, prompting for strict JSON: `{ vendor, amount, currency, date, category, tax }`. On success: status READY, `costCents` recorded, result stored in `resultJson`.
3. **Editable pre-fill**: the extraction pre-fills the expense form — the user can correct anything before saving. OCR output is a *suggestion*, never auto-committed.
4. **Manual entry** is always available (no receipt, or budget exhausted, or OCR failed — the flow degrades gracefully to a blank form).
5. **Special categories**: `MILEAGE` (user enters miles; amount computed from `policy.mileageRateCentsPerMile`), `PER_DIEM` (user picks the day; amount = `policy.perDiemRateCents`). Multi-currency: `amountCents` is stored in the expense's own `currency`; conversion is deferred to export time / finance (v1 does not do FX conversion — see §16).

### Approval state machine

```
DRAFT ──submit──▶ SUBMITTED ──approve──▶ APPROVED ──export──▶ EXPORTED
                     │
                     └──reject──▶ REJECTED ──resubmit──▶ SUBMITTED
```

- **Every transition goes through authz.** Submit requires `authorize(userId, tripId, "submit_expense")` and expense ownership; approve/reject requires `authorizeOrg(userId, orgId, "approve_expenses")` **plus** routing eligibility (the approver is the submitter's `reportsTo` manager, or — fallback — any MANAGER/FINANCE in the submitter's cost center); export requires `authorizeOrg(..., "export_expenses")`.
- A submitter may edit only `DRAFT`/`REJECTED` expenses; `EXPORTED` is terminal and immutable.
- Approve/reject stamps `approverId`, `approvedAt`, and optional `rejectionNote`.

### Policy evaluation

`ExpensePolicy` is a per-org row of thresholds — deliberately **not a rules engine**. On submit, `evaluatePolicy(expense, policy)` (pure function in `src/lib/policy.ts`, unit-tested) populates `policyFlags`:

- `RECEIPT_REQUIRED_MISSING` — amount over `receiptRequiredOverCents` with no receipt
- `LODGING_OVER_MAX` — LODGING category with nightly amount over `maxNightlyLodgingCents`
- `PER_DIEM_OVER_RATE` — PER_DIEM amount above `perDiemRateCents`

**Out-of-policy expenses still submit** — they are flagged, prominently badged in the approvals queue, and the approver decides. Policy never blocks.

---

## 8. Export subsystem

### Exporter interface & registry

Pluggable adapters behind one interface in `src/lib/exports/`:

```ts
// src/lib/exports/types.ts
export interface ExportContext {
  org: Organization;
  costCentersById: Map<string, CostCenter>;
  tripsById: Map<string, Trip>;
  usersById: Map<string, User>;
}

export interface Exporter {
  readonly format: ExportFormat;                 // "CSV" | "CONCUR" | "EXPENSIFY" | "QUICKBOOKS"
  readonly fileExtension: string;                // "csv"
  readonly contentType: string;                  // "text/csv"
  /** Render APPROVED expenses into a file body. Pure — no I/O, no status changes. */
  render(expenses: ExpenseWithRelations[], ctx: ExportContext): Promise<{ filename: string; body: Buffer }>;
}

// src/lib/exports/registry.ts
export const ExporterRegistry: Record<ExportFormat, Exporter> = {
  CSV: CsvExporter, CONCUR: ConcurTemplateExporter,
  EXPENSIFY: ExpensifyExporter, QUICKBOOKS: QuickBooksExporter,
};
```

The `runExport` server action (in `actions/exports.ts`) does the impure work around the pure adapter: authz gate → load selected APPROVED expenses → `exporter.render()` → upload file to Blob → create `ExportBatch { actorId, format, blobUrl, expenses }` → transition expenses to `EXPORTED`, all in one transaction. Adapters being pure functions makes them trivially unit-testable in Vitest with fixture expenses.

### Concrete adapters (v1, all file-based)

- **`CsvExporter`** — generic: `date, employee_email, trip, cost_center_code, category, vendor, description, amount, currency, receipt_url, policy_flags`.
- **`ConcurTemplateExporter`** — matches Concur's expense-import spec. Expected columns (implementers: verify against the customer org's actual Concur import template before finalizing — templates vary by Concur configuration):

  | Concur column | Source |
  |---|---|
  | Report Key / Report Name | one per export batch, e.g. `"{trip.name} – {batch.id}"` |
  | Employee ID | `user.email` (v1 proxy; see §16) |
  | Expense Type Code | map `ExpenseCategory` → Concur codes (e.g. `AIRFARE`→`AIRFR`, `MEALS`→`MEALS`, `LODGING`→`LODNG`) via a maintained lookup table |
  | Transaction Date | `spentAt` as `MM/DD/YYYY` |
  | Payment Type | `"Cash"` / `"Out of Pocket"` (v1 has no corporate-card feed) |
  | Transaction Amount | `amountCents / 100`, two decimals |
  | Transaction Currency | `currency` |
  | Vendor Name | `vendor` |
  | City / Location | `trip.destination` |
  | Attendees | submitter name (expanded attendee lists post-v1) |
  | Comment | `description` + any `policyFlags` |
  | Receipt Received | `receiptId != null` |

- **`ExpensifyExporter`** — Expensify bulk-import CSV: `Merchant, Amount, Date, Category, Description, Reimbursable, Currency`.
- **`QuickBooksExporter`** — QuickBooks Online expense-import CSV: `Date, Payee, Account (from cost-center code), Amount, Currency, Memo`.

### Post-v1: `ConcurApiAdapter`

Implements the **same `Exporter` interface** (plus a push step) against the SAP Concur Expense v4 REST API: OAuth 2.0 client credentials, create report → add expense entries → upload receipt images. **External dependency flag**: requires an SAP Concur partner/developer account and app certification — a weeks-long business process, which is exactly why v1 ships file export first. Do not build this in v1; just keep the interface clean so it slots in.

---

## 9. Rental car

`RentalCar` mirrors `Flight`/`Lodging` (schema in §6): vendor, pickup/dropoff times and locations, confirmation code, cost, optional loyalty program link.

**`needsCarSignal(trip)`** — a pure heuristic in `src/lib/rentals.ts` that flags "this trip likely needs a rental car" when *all* of:

1. The trip has at least one inbound `Flight` (someone is flying in), and
2. The venue/lodging appears far from the arrival airport — v1 proxy: no reliable geocoding, so use a simple check such as venue address city differing from the airport's metro, or a stored `venueDistanceFromAirportKm` if available; keep the function signature pure so the distance strategy can improve later, and
3. No `RentalCar` exists for that attendee and no ground-transport note on the trip.

When the signal fires, the trip page shows a dismissible **"Add a rental car?"** nudge card. It is a hint, never a blocker; false positives are acceptable, so keep the heuristic conservative and unit-test each clause.

**Expense linkage**: `addRentalCar` offers a "record as expense" toggle; when on and `costCents` is set, it auto-creates a linked `Expense` (category `RENTAL_CAR`, status DRAFT) and stores its id on `RentalCar.expenseId`.

---

## 10. Flights, lodging, loyalty (carried over)

These models port from the reference app nearly unchanged (schemas in §6), with one addition each: a `userId` (bookings are per-attendee on business trips, not per-party) and an optional `loyaltyProgramId`.

- **Flight**: airline, flight number, IATA airport pair, depart/arrive times, confirmation code, cost.
- **Lodging**: property name/address, check-in/out, confirmation code, nightly + total cost. `nightlyRateCents` feeds the `LODGING_OVER_MAX` policy check.
- **Loyalty**: `LoyaltyProgram` (global catalog, seeded: major airlines, hotel chains, rental agencies) + `UserLoyaltyAccount` (member number, status tier). Loyalty points matter to business travelers — surface the relevant account (and estimated points earned, a feature the reference app already proved out for lodging) on flight/lodging/rental cards when the user has a matching account.

---

## 11. AI usage & budget gating

AI use is deliberately minimal — two call sites, both budget-gated **per org**:

| Use | Model | Volume | Trigger |
|---|---|---|---|
| Receipt OCR (vision → structured JSON) | Claude **Haiku** | High (every receipt) | User uploads a receipt |
| Expense-report summary (optional prose summary of a trip's spend for approvers/finance) | Claude **Sonnet** | Low | User/manager clicks "Summarize" |

**The gate (required pattern, §4.3)** — in `src/lib/ai/client.ts`:

1. `assertAiBudget(orgId)`: `SELECT SUM(costCents) FROM AiOutput WHERE orgId = ?` — throw a typed `AiBudgetExceededError` if `>= org.aiBudgetCents` (default from `ORG_AI_BUDGET_CENTS`, per-org override on `Organization`).
2. Insert `AiOutput` (QUEUED→RUNNING) *before* calling the API, so a crashed call is visible in the ledger.
3. Call the SDK; compute cost from the response's token usage and current model pricing; update the row to READY (with `costCents`, `resultJson`) or FAILED (with `error`).

UI copes gracefully with budget exhaustion: OCR button disabled with an explanatory tooltip; manual entry unaffected. **Never a frontier model at runtime.** Live AI calls can be slow — check `AiOutput.status` in the DB before assuming a server action is hung.

---

## 12. Server-action inventory

One `"use server"` file per domain under `src/lib/actions/`. Representative signatures with their gates (every action also derives `userId` from the NextAuth session — never from client input):

| File | Representative actions | Gate |
|---|---|---|
| `orgs.ts` | `createOrg(input)`, `updateOrgSettings(orgId, input)` | session-only for create; `authorizeOrg(u, orgId, "manage_org_settings")` |
| `orgMembers.ts` | `inviteMember(orgId, email, role)`, `setRole(orgId, memberId, role)`, `setReportsTo(orgId, memberId, managerId)` | `authorizeOrg(u, orgId, "manage_members")` |
| `trips.ts` | `createTrip(orgId, input)`, `updateTrip(tripId, input)`, `deleteTrip(tripId)` | `authorizeOrg(u, orgId, "create_trip")`; `authorize(u, tripId, "edit_trip" \| "delete_trip")` |
| `expenses.ts` | `createReceiptAndOcr(tripId, formData)`, `saveExpense(tripId, input)`, `submitExpense(expenseId)` | `authorize(u, tripId, "submit_expense")` (+ ownership; OCR also passes the AI budget gate) |
| `approvals.ts` | `approveExpense(expenseId)`, `rejectExpense(expenseId, note)` | `authorizeOrg(u, orgId, "approve_expenses")` + routing eligibility (reportsTo / cost-center fallback) |
| `exports.ts` | `runExport(orgId, format, expenseIds)` | `authorizeOrg(u, orgId, "export_expenses")` |
| `rentals.ts` | `addRentalCar(tripId, input, { createExpense })`, `dismissCarNudge(tripId)` | `authorize(u, tripId, "add_booking")` |
| `flights.ts` / `lodging.ts` | `addFlight(tripId, input)`, `addLodging(tripId, input)`, delete variants | `authorize(u, tripId, "add_booking")` |
| `loyalty.ts` | `upsertLoyaltyAccount(programId, memberNumber, tier)` | session-only (user-scoped data) |
| `policy.ts` | `updatePolicy(orgId, input)` | `authorizeOrg(u, orgId, "manage_policy")` |

---

## 13. Route/page map

```
src/app/
  page.tsx                          # marketing / sign-in
  dashboard/page.tsx                # cross-org: my orgs, my upcoming trips, my draft expenses
  orgs/[orgId]/
    page.tsx                        # org dashboard: trips, spend snapshot by cost center
    members/page.tsx                # roster, roles, reporting lines        (ADMIN)
    cost-centers/page.tsx           #                                       (ADMIN/FINANCE)
    policy/page.tsx                 # expense policy editor                 (ADMIN/FINANCE)
    approvals/page.tsx              # manager approvals queue (SUBMITTED, policy-flag badges)
    exports/page.tsx                # finance console: select APPROVED → format → download; batch history
    trips/[tripId]/
      page.tsx                      # trip overview: venue/event, attendees, budget vs actual, car nudge
      expenses/page.tsx             # trip expense list
      expenses/new/page.tsx         # capture: receipt upload → OCR pre-fill → form
      travel/page.tsx               # flights / lodging / rental cars
  expenses/[expenseId]/page.tsx     # expense detail (receipt image, status timeline, flags)
  profile/page.tsx                  # loyalty accounts, account settings
  admin/page.tsx                    # platform admin (ADMIN_EMAILS gate; redirects non-admins)
  api/auth/[...nextauth]/route.ts   # the only route handler; everything else is Server Actions
```

Pages are React Server Components fetching via Prisma directly; reads apply the same visibility rules as `authorize`/`authorizeOrg` (call the gate in the page/layout before querying). Mutations go exclusively through the server actions in §12.

---

## 14. Build order / phasing

**Phase 0 — Foundation**: scaffold, Prisma schema + first migration, NextAuth (Google + dev credentials), `authz.ts` with both tiers + unit tests for the role maps, org/member/cost-center CRUD, seed script (one org, four users covering all roles, a reporting line).

**Phase 1 — Trips & travel**: trip CRUD with corporate fields, attendees, flights/lodging/rental cars, loyalty accounts, `needsCarSignal` + nudge card.

**Phase 2 — Expenses (headline)**: Blob receipt upload, `AiOutput` ledger + budget gate, Haiku OCR → pre-filled form, manual entry, mileage/per-diem, policy evaluation on submit, full approval state machine + approvals queue.

**Phase 3 — Exports**: `Exporter` interface + registry, all four file adapters (CSV first, it validates the pipeline), `ExportBatch` + finance console, EXPORTED transition.

**Phase 4 — Polish & ship**: Sonnet report summaries, `/admin`, empty states, `.vercelignore`, deploy via git push.

**Post-v1 (explicitly out of scope now)**: direct Concur API push (`ConcurApiAdapter` — blocked on SAP partner account + certification), full conference event/session management, analytics dashboards, sophisticated approval routing (multi-level chains, delegation, amount-based escalation), corporate-card transaction feeds, FX conversion.

---

## 15. Explicitly-dropped features (from the reference app)

These consumer road-trip features are **deliberately absent**. Do not port them:

| Dropped | Why |
|---|---|
| Road-trip itinerary planner (waypoints, drive-day/overnight-stop planning) | Business trips are point-to-point; the venue/event fields on `Trip` replace it |
| Montage/video generation | Consumer keepsake; no business value |
| Photo highlight AI tagging | No photo-sharing feature to feed it |
| Social sharing / party photo feeds / updates | Corporate travel is private by default |
| Proximity push notifications & live location | Privacy liability in an employment context |
| Check-ins / trip journals | Consumer engagement feature |
| AI lodging/food/local-events research | Replaced by structured booking records; keeps AI surface minimal |

**Kept and repurposed**: the Blob-upload pipeline (photos → receipt images) and the AI budget-gating infrastructure (`AiOutput` ledger, per-tenant budget — now per-org instead of per-trip).

---

## 16. Open questions / decisions for implementers

1. **Concur template variance**: Concur import formats are configuration-specific. Build `ConcurTemplateExporter` against the documented standard template, keep the category→expense-type-code map in one editable lookup table, and validate with a real customer template before calling it done.
2. **Employee ID in exports**: v1 uses email as the employee identifier. Orgs will eventually need a `OrgMember.employeeId` field mapped to their HR system — cheap to add now if convenient.
3. **FX conversion**: expenses store native currency only. Does finance need normalized org-currency totals on the dashboard/export? If so, pick a rates source (post-v1 candidate).
4. **Venue distance for `needsCarSignal`**: v1 has no geocoding. Decide between a crude city-string heuristic, a manual "venue is far from airport" checkbox, or adding a geocoding dependency.
5. **Org invitations**: invite-by-email needs a flow for invitees without accounts yet (pending-invite row keyed on email, claimed at first sign-in) — settle before Phase 0 ends.
6. **Receipt retention/privacy**: receipts may contain personal data. Decide Blob retention policy and whether receipt URLs need signed/short-lived access rather than public URLs.
7. **Approval routing edge case**: what if the submitter *is* the top manager (no `reportsTo`, no other MANAGER/FINANCE in their cost center)? Suggested: fall back to any org FINANCE, then ADMIN — confirm and encode in one routing function with tests.
8. **Per-diem partial days**: first/last travel days are often reimbursed at 75%. v1 ships full-day only; leave the rate math in one pure function so this is a one-line policy addition.
