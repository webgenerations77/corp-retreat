"use server";

import { revalidatePath } from "next/cache";
import { ExpenseStatus, ExportFormat } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction } from "@/lib/actions/helpers";
import { getExporter } from "@/lib/exports/registry";
import type { ExportContext, ExpenseWithRelations } from "@/lib/exports/types";
import { uploadExportFile } from "@/lib/blob";

function parseFormat(value: string): ExportFormat {
  if (value in ExportFormat) return value as ExportFormat;
  throw new Error(`Unknown export format: ${value}`);
}

/**
 * Run an export (§8). Gate: authorizeOrg(export_expenses). The impure work
 * around the pure adapter: load selected APPROVED expenses → render → upload to
 * Blob → create ExportBatch → transition expenses to EXPORTED, all in one
 * transaction. Returns the batch id and file URL.
 */
export async function runExport(
  orgId: string,
  formatRaw: string,
  expenseIds: string[],
) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "export_expenses");

    const format = parseFormat(formatRaw);
    if (expenseIds.length === 0) throw new Error("Select at least one expense to export");

    // Load only APPROVED expenses that belong to this org.
    const expenses = (await prisma.expense.findMany({
      where: {
        id: { in: expenseIds },
        status: ExpenseStatus.APPROVED,
        trip: { orgId },
      },
      include: { receipt: true },
    })) as ExpenseWithRelations[];

    if (expenses.length === 0) {
      throw new Error("None of the selected expenses are approved and exportable");
    }

    // Build the export context (org + lookups the adapters need).
    const [org, costCenters, trips, users] = await Promise.all([
      prisma.organization.findUniqueOrThrow({ where: { id: orgId } }),
      prisma.costCenter.findMany({ where: { orgId } }),
      prisma.trip.findMany({ where: { id: { in: expenses.map((e) => e.tripId) } } }),
      prisma.user.findMany({ where: { id: { in: expenses.map((e) => e.userId) } } }),
    ]);

    const ctx: ExportContext = {
      org,
      costCentersById: new Map(costCenters.map((c) => [c.id, c])),
      tripsById: new Map(trips.map((t) => [t.id, t])),
      usersById: new Map(users.map((u) => [u.id, u])),
    };

    const exporter = getExporter(format);
    const { filename, body } = await exporter.render(expenses, ctx);

    // Upload the generated file (impure) BEFORE the transaction so a failed
    // upload doesn't leave a batch pointing at a nonexistent file.
    const blobUrl = await uploadExportFile(filename, body, exporter.contentType);

    const batch = await prisma.$transaction(async (tx) => {
      const created = await tx.exportBatch.create({
        data: { orgId, actorId: userId, format, blobUrl },
        select: { id: true },
      });
      await tx.expense.updateMany({
        where: { id: { in: expenses.map((e) => e.id) } },
        data: { status: ExpenseStatus.EXPORTED, exportBatchId: created.id },
      });
      return created;
    });

    revalidatePath(`/orgs/${orgId}/exports`);
    return { batchId: batch.id, blobUrl, count: expenses.length };
  });
}
