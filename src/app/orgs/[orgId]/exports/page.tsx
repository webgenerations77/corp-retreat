import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { ExportConsole } from "@/components/export-console";
import { PageHeader, Card, EmptyState, Badge } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

// Finance export console (ARCHITECTURE.md §8, §13). Select APPROVED → format →
// download; batch history below. Gate: export_expenses.
export default async function ExportsPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  await authorizeOrg(userId, orgId, "export_expenses");

  const [approved, batches] = await Promise.all([
    prisma.expense.findMany({
      where: { status: "APPROVED", trip: { orgId } },
      include: { user: true, trip: { select: { name: true } } },
      orderBy: { approvedAt: "asc" },
    }),
    prisma.exportBatch.findMany({
      where: { orgId },
      include: { _count: { select: { expenses: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const rows = approved.map((e) => ({
    id: e.id,
    vendor: e.vendor,
    category: e.category,
    amountCents: e.amountCents,
    currency: e.currency,
    spentAt: e.spentAt.toISOString(),
    tripName: e.trip.name,
    submitter: e.user.name ?? e.user.email ?? "—",
    flags: e.policyFlags.length,
  }));

  return (
    <div>
      <PageHeader
        title="Exports"
        subtitle="Export approved spend to Concur, Expensify, QuickBooks, or CSV. Exported expenses become read-only."
      />

      <ExportConsole orgId={orgId} rows={rows} />

      <div className="mt-10">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Batch history
        </h2>
        {batches.length === 0 ? (
          <EmptyState title="No export batches yet." />
        ) : (
          <Card>
            <ul className="divide-y divide-slate-100">
              {batches.map((b) => (
                <li key={b.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Badge tone="blue">{b.format}</Badge>
                    <span className="text-sm text-slate-600">
                      {b._count.expenses} expenses · {formatDateTime(b.createdAt)}
                    </span>
                  </div>
                  <a href={b.blobUrl} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
