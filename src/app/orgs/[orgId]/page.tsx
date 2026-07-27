import Link from "next/link";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorizeOrg, orgRoleCan } from "@/lib/authz";
import { createTrip } from "@/lib/actions/trips";
import { ActionForm } from "@/components/action-form";
import {
  Card,
  CardBody,
  PageHeader,
  EmptyState,
  Badge,
  Field,
  inputClass,
} from "@/components/ui";
import { formatDateRange } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { TripType } from "@prisma/client";

export default async function OrgOverviewPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  const membership = await authorizeOrg(userId, orgId, "view_org");
  const canViewAll = orgRoleCan(membership.role, "view_all_trips");

  const [trips, costCenters, spendByCc] = await Promise.all([
    prisma.trip.findMany({
      // ADMIN/FINANCE see all org trips; others only their own (§5 visibility).
      where: canViewAll ? { orgId } : { orgId, members: { some: { userId } } },
      include: { costCenter: true, _count: { select: { expenses: true, members: true } } },
      orderBy: { startDate: "desc" },
    }),
    prisma.costCenter.findMany({ where: { orgId }, orderBy: { code: "asc" } }),
    prisma.expense.groupBy({
      by: ["costCenterId"],
      where: { trip: { orgId }, status: { in: ["APPROVED", "EXPORTED"] } },
      _sum: { amountCents: true },
    }),
  ]);

  const spendMap = new Map(spendByCc.map((s) => [s.costCenterId, s._sum.amountCents ?? 0]));

  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle={canViewAll ? "All trips and approved spend in this org." : "Your trips in this org."}
      />

      <div className="grid gap-8 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Trips</h2>
          {trips.length === 0 ? (
            <EmptyState title="No trips yet." hint="Create the first trip on the right." />
          ) : (
            <div className="space-y-3">
              {trips.map((t) => (
                <Link key={t.id} href={`/orgs/${orgId}/trips/${t.id}`}>
                  <Card className="transition hover:border-indigo-300 hover:shadow">
                    <CardBody className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-slate-900">{t.name}</h3>
                          <Badge tone="purple">{t.type.replace("_", " ")}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-slate-500">
                          {t.destination}
                          {t.costCenter ? ` · ${t.costCenter.code}` : ""} ·{" "}
                          {t._count.members} attendees · {t._count.expenses} expenses
                        </p>
                      </div>
                      <div className="text-right text-sm text-slate-500">
                        <div>{formatDateRange(t.startDate, t.endDate)}</div>
                        {t.budgetCents != null && (
                          <div className="text-xs">Budget {formatCents(t.budgetCents)}</div>
                        )}
                      </div>
                    </CardBody>
                  </Card>
                </Link>
              ))}
            </div>
          )}

          {canViewAll && costCenters.length > 0 && (
            <div className="mt-8">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Approved spend by cost center
              </h2>
              <Card>
                <ul className="divide-y divide-slate-100">
                  {costCenters.map((cc) => (
                    <li key={cc.id} className="flex items-center justify-between px-5 py-3">
                      <span className="text-sm text-slate-700">
                        {cc.name} <span className="text-slate-400">({cc.code})</span>
                      </span>
                      <span className="text-sm font-medium text-slate-900">
                        {formatCents(spendMap.get(cc.id) ?? 0)}
                      </span>
                    </li>
                  ))}
                  {spendMap.has(null) && (
                    <li className="flex items-center justify-between px-5 py-3">
                      <span className="text-sm text-slate-500">Uncategorized</span>
                      <span className="text-sm font-medium text-slate-900">
                        {formatCents(spendMap.get(null) ?? 0)}
                      </span>
                    </li>
                  )}
                </ul>
              </Card>
            </div>
          )}
        </section>

        <aside>
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-slate-900">New trip</h2>
              <ActionForm action={createTrip.bind(null, orgId)} submitLabel="Create trip">
                <div className="space-y-3">
                  <Field label="Name">
                    <input name="name" required className={inputClass} placeholder="AWS re:Invent 2026" />
                  </Field>
                  <Field label="Type">
                    <select name="type" className={inputClass} defaultValue={TripType.BUSINESS_TRIP}>
                      {Object.values(TripType).map((t) => (
                        <option key={t} value={t}>
                          {t.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Destination">
                    <input name="destination" required className={inputClass} placeholder="Las Vegas, NV" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Start">
                      <input name="startDate" type="date" required className={inputClass} />
                    </Field>
                    <Field label="End">
                      <input name="endDate" type="date" required className={inputClass} />
                    </Field>
                  </div>
                  <Field label="Cost center">
                    <select name="costCenterId" className={inputClass} defaultValue="">
                      <option value="">— none —</option>
                      {costCenters.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.name} ({cc.code})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Budget (USD, optional)">
                    <input name="budget" type="number" step="0.01" min="0" className={inputClass} placeholder="5000" />
                  </Field>
                </div>
              </ActionForm>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}
