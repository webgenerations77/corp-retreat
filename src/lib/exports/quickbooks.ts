import {
  type Exporter,
  type ExpenseWithRelations,
  type ExportContext,
  toCsvBuffer,
  formatDateISO,
  centsToAmount,
} from "@/lib/exports/types";

// QuickBooks Online expense-import CSV (ARCHITECTURE.md §8). Pure.
// Account column is derived from the cost-center code.
export const QuickBooksExporter: Exporter = {
  format: "QUICKBOOKS",
  fileExtension: "csv",
  contentType: "text/csv",

  async render(expenses: ExpenseWithRelations[], ctx: ExportContext) {
    const header = ["Date", "Payee", "Account", "Amount", "Currency", "Memo"];

    const rows = expenses.map((e) => {
      const cc = e.costCenterId ? ctx.costCentersById.get(e.costCenterId) : null;
      const memo = [e.description ?? "", ...e.policyFlags].filter(Boolean).join("; ");
      return [
        formatDateISO(e.spentAt),
        e.vendor,
        cc?.code ?? "Uncategorized",
        centsToAmount(e.amountCents),
        e.currency,
        memo,
      ];
    });

    return {
      filename: `quickbooks-${ctx.org.id}.csv`,
      body: toCsvBuffer(header, rows),
    };
  },
};
