import {
  type Exporter,
  type ExpenseWithRelations,
  type ExportContext,
  toCsvBuffer,
  formatDateISO,
  centsToAmount,
} from "@/lib/exports/types";

// Expensify bulk-import CSV (ARCHITECTURE.md §8). Pure.
export const ExpensifyExporter: Exporter = {
  format: "EXPENSIFY",
  fileExtension: "csv",
  contentType: "text/csv",

  async render(expenses: ExpenseWithRelations[], ctx: ExportContext) {
    const header = [
      "Merchant",
      "Amount",
      "Date",
      "Category",
      "Description",
      "Reimbursable",
      "Currency",
    ];

    const rows = expenses.map((e) => [
      e.vendor,
      centsToAmount(e.amountCents),
      formatDateISO(e.spentAt),
      e.category,
      e.description ?? "",
      "yes", // v1: all out-of-pocket expenses are reimbursable
      e.currency,
    ]);

    return {
      filename: `expensify-${ctx.org.id}.csv`,
      body: toCsvBuffer(header, rows),
    };
  },
};
