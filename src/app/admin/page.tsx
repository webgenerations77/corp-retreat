import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/admin";
import { TopBar } from "@/components/top-bar";
import { Card, PageHeader, EmptyState } from "@/components/ui";
import { formatCents } from "@/lib/money";

// Platform admin console (ARCHITECTURE.md §5): orgs and AI spend across the
// platform. Non-admins are redirected — never shown a 403.
export default async function AdminPage() {
  const userId = await requireUserId();
  const session = await auth();

  const admin = await isAdmin(userId);
  if (!admin) redirect("/dashboard");

  const [orgs, spend] = await Promise.all([
    prisma.organization.findMany({
      include: { _count: { select: { members: true, trips: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.aiOutput.groupBy({
      by: ["orgId"],
      _sum: { costCents: true },
    }),
  ]);

  const spendByOrg = new Map<string, number>(
    spend.map((row) => [row.orgId, row._sum.costCents ?? 0]),
  );

  return (
    <div>
      <TopBar email={session?.user?.email} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <PageHeader
          title="Platform admin"
          subtitle="Organizations and AI spend across the platform."
        />

        {orgs.length === 0 ? (
          <EmptyState title="No organizations yet." />
        ) : (
          <Card className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3">Organization</th>
                  <th className="px-5 py-3">Members</th>
                  <th className="px-5 py-3">Trips</th>
                  <th className="px-5 py-3">AI budget</th>
                  <th className="px-5 py-3">AI spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map((org) => (
                  <tr key={org.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {org.name}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {org._count.members}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {org._count.trips}
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {formatCents(org.aiBudgetCents)}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-700">
                      {formatCents(spendByOrg.get(org.id) ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </main>
    </div>
  );
}
