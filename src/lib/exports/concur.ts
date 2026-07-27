import { ExpenseCategory } from "@prisma/client";
import {
  type Exporter,
  type ExpenseWithRelations,
  type ExportContext,
  toCsvBuffer,
  formatDateMDY,
  centsToAmount,
} from "@/lib/exports/types";

// Concur template exporter (ARCHITECTURE.md §8). Pure. NOTE: Concur import
// formats are configuration-specific — verify columns against the customer
// org's actual Concur template before finalizing (§16.1). The category→code
// map is kept in ONE editable lookup table so it's a one-line change per org.
const EXPENSE_TYPE_CODE: Record<ExpenseCategory, string> = {
  AIRFARE: "AIRFR",
  LODGING: "LODNG",
  MEALS: "MEALS",
  GROUND_TRANSPORT: "GRNDT",
  RENTAL_CAR: "CARRT",
  FUEL: "FUELG",
  REGISTRATION: "REGST",
  MILEAGE: "MILEG",
  PER_DIEM: "PERDM",
  ENTERTAINMENT: "ENTMT",
  SUPPLIES: "OFCSP",
  OTHER: "OTHER",
};

export const ConcurTemplateExporter: Exporter = {
  format: "CONCUR",
  fileExtension: "csv",
  contentType: "text/csv",

  async render(expenses: ExpenseWithRelations[], ctx: ExportContext) {
    const header = [
      "Report Name",
      "Employee ID",
      "Expense Type Code",
      "Transaction Date",
      "Payment Type",
      "Transaction Amount",
      "Transaction Currency",
      "Vendor Name",
      "City/Location",
      "Attendees",
      "Comment",
      "Receipt Received",
    ];

    const rows = expenses.map((e) => {
      const user = ctx.usersById.get(e.userId);
      const trip = ctx.tripsById.get(e.tripId);
      const comment = [e.description ?? "", ...e.policyFlags]
        .filter(Boolean)
        .join("; ");
      return [
        trip ? `${trip.name}` : "Expense Report",
        user?.email ?? "", // v1 proxy for Employee ID (§16.2)
        EXPENSE_TYPE_CODE[e.category],
        formatDateMDY(e.spentAt),
        "Out of Pocket", // v1 has no corporate-card feed
        centsToAmount(e.amountCents),
        e.currency,
        e.vendor,
        trip?.destination ?? "",
        user?.name ?? user?.email ?? "",
        comment,
        e.receiptId ? "Y" : "N",
      ];
    });

    return {
      filename: `concur-${ctx.org.id}.csv`,
      body: toCsvBuffer(header, rows),
    };
  },
};
