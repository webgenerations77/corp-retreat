import Link from "next/link";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { isEligibleApprover } from "@/lib/approvals";
import { PageHeader, Card, EmptyState, Badge, LinkButton } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { OrgRole } from "@prisma/client";

// Manager approvals queue (ARCHITECTURE.md §13). Shows SUBMITTED expenses the
// current approver is routing-eligible for (§5, §7, §16.7), with policy-flag badges.
export default async function ApprovalsPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  const approver = await authorizeOrg(userId, orgId, "approve_expenses");

  const submitted = await prisma.expense.findMany({
    where: { status: "SUBMITTED", trip: { orgId } },
    include: { user: true, trip: { select: { id: true, name: true } } },
    orderBy: { updatedAt: "asc" },
  });

  // Batch the routing inputs: submitter memberships + MANAGER/FINANCE counts per cost center.
  const submitterUserIds = [...new Set(submitted.map((e) => e.userId))];
  const submitterMembers = await prisma.orgMember.findMany({
    where: { orgId, userId: { in: submitterUserIds } },
    select: { userId: true, id: true, role: true, reportsToId: true, costCenterId: true },
  });
  const memberByUser = new Map(submitterMembers.map((m) => [m.userId, m]));

  const ccCounts = await prisma.orgMember.groupBy({
    by: ["costCenterId"],
    where: { orgId, role: { in: [OrgRole.MANAGER, OrgRole.FINANCE] } },
    _count: { _all: true },
  });
  const ccManagerCount = new Map(ccCounts.map((c) => [c.costCenterId, c._count._all]));

  const queue = submitted.filter((e) => {
    const submitter = memberByUser.get(e.userId);
    if (!submitter) return false;
    // MANAGER/FINANCE in the cost center, excluding the submitter if they're one.
    const rawCount = submitter.costCenterId ? ccManagerCount.get(submitter.costCenterId) ?? 0 : 0;
    const selfIsManager =
      submitter.role === OrgRole.MANAGER || submitter.role === OrgRole.FINANCE;
    const costCenterHasEligibleManager = rawCount - (selfIsManager ? 1 : 0) > 0;
    return isEligibleApprover({
      approverMemberId: approver.memberId,
      approverRole: approver.role,
      approverCostCenterId: approver.costCenterId,
      submitterReportsToId: submitter.reportsToId,
      submitterCostCenterId: submitter.costCenterId,
      costCenterHasEligibleManager,
    });
  });

  return (
    <div>
      <PageHeader
        title="Approvals"
        subtitle="Submitted expenses routed to you. Out-of-policy items are badged — you decide."
      />

      {queue.length === 0 ? (
        <EmptyState title="Nothing awaiting your approval." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Submitter</th>
                  <th className="px-4 py-3">Trip</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Flags</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queue.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-700">{e.user.name ?? e.user.email}</td>
                    <td className="px-4 py-3">
                      <Link href={`/orgs/${orgId}/trips/${e.trip.id}`} className="text-slate-600 hover:text-indigo-600">
                        {e.trip.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{e.vendor}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(e.spentAt)}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">
                      {formatCents(e.amountCents, e.currency)}
                    </td>
                    <td className="px-4 py-3">
                      {e.policyFlags.length > 0 ? (
                        <Badge tone="amber">{e.policyFlags.length} flag(s)</Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <LinkButton href={`/expenses/${e.id}`} variant="secondary">
                        Review
                      </LinkButton>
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
