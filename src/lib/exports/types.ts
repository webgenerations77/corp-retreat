import type {
  Organization,
  CostCenter,
  Trip,
  User,
  Expense,
  Receipt,
  ExportFormat,
} from "@prisma/client";

// Exporter interface & context (ARCHITECTURE.md §8). Adapters are PURE — no I/O,
// no status changes. The impure work (load, upload, transition) lives in the
// runExport server action.

export type ExpenseWithRelations = Expense & {
  receipt: Receipt | null;
};

export type ExportContext = {
  org: Organization;
  costCentersById: Map<string, CostCenter>;
  tripsById: Map<string, Trip>;
  usersById: Map<string, User>;
};

export interface Exporter {
  readonly format: ExportFormat;
  readonly fileExtension: string; // "csv"
  readonly contentType: string; // "text/csv"
  /** Render APPROVED expenses into a file body. Pure. */
  render(
    expenses: ExpenseWithRelations[],
    ctx: ExportContext,
  ): Promise<{ filename: string; body: Buffer }>;
}

// ---- Shared CSV helpers (pure) ----

/** RFC-4180 field escaping. */
export function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function csvRow(fields: (string | number | null | undefined)[]): string {
  return fields.map(csvField).join(",");
}

export function toCsvBuffer(header: string[], rows: (string | number | null | undefined)[][]): Buffer {
  const lines = [csvRow(header), ...rows.map(csvRow)];
  return Buffer.from(lines.join("\r\n"), "utf-8");
}

export function formatDateMDY(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

export function formatDateISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Cents → two-decimal major-unit string (e.g. 4250 → "42.50"). */
export function centsToAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}
