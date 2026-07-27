import {
  type Exporter,
  type ExpenseWithRelations,
  type ExportContext,
  toCsvBuffer,
  formatDateISO,
  centsToAmount,
} from "@/lib/exports/types";

// Generic CSV exporter (ARCHITECTURE.md §8). Pure.
export const CsvExporter: Exporter = {
  format: "CSV",
  fileExtension: "csv",
  contentType: "text/csv",

  async render(expenses: ExpenseWithRelations[], ctx: ExportContext) {
    const header = [
      "date",
      "employee_email",
      "trip",
      "cost_center_code",
      "category",
      "vendor",
      "description",
      "amount",
      "currency",
      "receipt_url",
      "policy_flags",
    ];

    const rows = expenses.map((e) => {
      const user = ctx.usersById.get(e.userId);
      const trip = ctx.tripsById.get(e.tripId);
      const cc = e.costCenterId ? ctx.costCentersById.get(e.costCenterId) : null;
      return [
        formatDateISO(e.spentAt),
        user?.email ?? "",
        trip?.name ?? "",
        cc?.code ?? "",
        e.category,
        e.vendor,
        e.description ?? "",
        centsToAmount(e.amountCents),
        e.currency,
        e.receipt?.blobUrl ?? "",
        e.policyFlags.join("|"),
      ];
    });

    return {
      filename: `expenses-${ctx.org.id}.csv`,
      body: toCsvBuffer(header, rows),
    };
  },
};
