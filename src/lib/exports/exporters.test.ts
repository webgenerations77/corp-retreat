import { describe, it, expect } from "vitest";
import type { Organization, CostCenter, Trip, User } from "@prisma/client";
import { ExporterRegistry } from "@/lib/exports/registry";
import type { ExpenseWithRelations, ExportContext } from "@/lib/exports/types";

// Adapters are pure functions → trivially testable with fixture expenses (§8).

const org = { id: "org1", name: "Acme", aiBudgetCents: 500 } as Organization;
const cc = { id: "cc1", orgId: "org1", name: "Engineering", code: "ENG-100" } as CostCenter;
const trip = { id: "trip1", orgId: "org1", name: "AWS re:Invent", destination: "Las Vegas" } as Trip;
const user = { id: "u1", email: "tara@acme.test", name: "Tara Traveler" } as User;

const ctx: ExportContext = {
  org,
  costCentersById: new Map([[cc.id, cc]]),
  tripsById: new Map([[trip.id, trip]]),
  usersById: new Map([[user.id, user]]),
};

const expense: ExpenseWithRelations = {
  id: "e1",
  tripId: "trip1",
  userId: "u1",
  costCenterId: "cc1",
  category: "MEALS",
  vendor: "Joe's Diner, LLC",
  amountCents: 4250,
  currency: "USD",
  spentAt: new Date("2026-03-15T00:00:00Z"),
  description: "Team dinner",
  receiptId: "r1",
  receipt: {
    id: "r1",
    blobUrl: "https://blob/receipt.png",
    contentType: "image/png",
    ocrOutputId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  mileage: null,
  perDiemDay: null,
  status: "APPROVED",
  policyFlags: ["RECEIPT_REQUIRED_MISSING"],
  approverId: "m1",
  approvedAt: new Date(),
  rejectionNote: null,
  exportBatchId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("CsvExporter", () => {
  it("renders a header and one row with escaped fields", async () => {
    const { filename, body } = await ExporterRegistry.CSV.render([expense], ctx);
    const text = body.toString("utf-8");
    const lines = text.split("\r\n");
    expect(filename).toMatch(/\.csv$/);
    expect(lines[0]).toContain("employee_email");
    // vendor contains a comma → must be quoted
    expect(lines[1]).toContain('"Joe\'s Diner, LLC"');
    expect(lines[1]).toContain("tara@acme.test");
    expect(lines[1]).toContain("ENG-100");
    expect(lines[1]).toContain("42.50");
    expect(lines[1]).toContain("2026-03-15");
    expect(lines[1]).toContain("RECEIPT_REQUIRED_MISSING");
  });
});

describe("ConcurTemplateExporter", () => {
  it("maps category to a Concur type code and formats the date MM/DD/YYYY", async () => {
    const { body } = await ExporterRegistry.CONCUR.render([expense], ctx);
    const text = body.toString("utf-8");
    expect(text).toContain("MEALS"); // MEALS → MEALS code
    expect(text).toContain("03/15/2026");
    expect(text).toContain("Out of Pocket");
    expect(text).toContain("Las Vegas");
    // Receipt Received = Y
    expect(text.trim().split("\r\n")[1].endsWith(",Y")).toBe(true);
  });
});

describe("ExpensifyExporter", () => {
  it("uses Expensify column names", async () => {
    const { body } = await ExporterRegistry.EXPENSIFY.render([expense], ctx);
    const header = body.toString("utf-8").split("\r\n")[0];
    expect(header).toBe("Merchant,Amount,Date,Category,Description,Reimbursable,Currency");
  });
});

describe("QuickBooksExporter", () => {
  it("uses the cost-center code as the Account", async () => {
    const { body } = await ExporterRegistry.QUICKBOOKS.render([expense], ctx);
    const row = body.toString("utf-8").split("\r\n")[1];
    expect(row).toContain("ENG-100");
    expect(row).toContain("42.50");
  });

  it("falls back to Uncategorized when there is no cost center", async () => {
    const noCcExpense = { ...expense, costCenterId: null };
    const { body } = await ExporterRegistry.QUICKBOOKS.render([noCcExpense], ctx);
    expect(body.toString("utf-8")).toContain("Uncategorized");
  });
});
