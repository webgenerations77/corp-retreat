import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorize, AuthzError } from "@/lib/authz";
import { PageHeader, Card, EmptyState, StatusBadge, Badge, LinkButton } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/money";

export default async function TripExpensesPage({
  params,
}: {
  params: Promise<{ orgId: string; tripId: string }>;
}) {
  const { orgId, tripId } = await params;
  const userId = await requireUserId();

  try {
    await authorize(userId, tripId, "view_trip");
  } catch (err) {
    if (err instanceof AuthzError) redirect(`/orgs/${orgId}`);
    throw err;
  }

  const [trip, expenses] = await Promise.all([
    prisma.trip.findUniqueOrThrow({ where: { id: tripId }, select: { name: true } }),
    prisma.expense.findMany({
      where: { tripId },
      include: { user: true },
      orderBy: { spentAt: "desc" },
    }),
  ]);

  const base = `/orgs/${orgId}/trips/${tripId}`;

  return (
    <div>
      <PageHeader
        title={`Expenses — ${trip.name}`}
        subtitle="All expenses recorded for this trip."
        action={<LinkButton href={`${base}/expenses/new`}>Add expense</LinkButton>}
      />

      {expenses.length === 0 ? (
        <EmptyState title="No expenses yet." hint="Capture a receipt or enter one manually." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Submitter</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-500">{formatDate(e.spentAt)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/expenses/${e.id}`} className="font-medium text-indigo-600 hover:text-indigo-500">
                        {e.vendor}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{e.category}</td>
                    <td className="px-4 py-3 text-slate-600">{e.user.name ?? e.user.email}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">
                      {formatCents(e.amountCents, e.currency)}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                    <td className="px-4 py-3">
                      {e.policyFlags.length > 0 && <Badge tone="amber">{e.policyFlags.length} flag(s)</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
