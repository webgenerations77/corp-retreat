import Link from "next/link";
import { requireUserId } from "@/lib/session";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/admin";
import { createOrg } from "@/lib/actions/orgs";
import { TopBar } from "@/components/top-bar";
import { ActionForm } from "@/components/action-form";
import {
  Card,
  CardBody,
  PageHeader,
  EmptyState,
  Badge,
  StatusBadge,
  Field,
  inputClass,
} from "@/components/ui";
import { formatDateRange } from "@/lib/format";
import { formatCents } from "@/lib/money";

// Cross-org dashboard (ARCHITECTURE.md §13): my orgs, upcoming trips, draft expenses.
export default async function DashboardPage() {
  const userId = await requireUserId();
  const session = await auth();

  const [memberships, upcomingTrips, draftExpenses, admin] = await Promise.all([
    prisma.orgMember.findMany({
      where: { userId },
      include: { org: { include: { _count: { select: { trips: true, members: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.trip.findMany({
      where: { members: { some: { userId } }, endDate: { gte: new Date(new Date().toDateString()) } },
      include: { org: true },
      orderBy: { startDate: "asc" },
      take: 8,
    }),
    prisma.expense.findMany({
      where: { userId, status: { in: ["DRAFT", "REJECTED"] } },
      include: { trip: true },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    isAdmin(userId),
  ]);

  return (
    <div>
      <TopBar email={session?.user?.email} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <PageHeader title="Dashboard" subtitle="Your organizations, trips, and open expenses." />

        <div className="grid gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2 space-y-8">
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Organizations
              </h2>
              {memberships.length === 0 ? (
                <EmptyState title="You're not in any organization yet." hint="Create one to get started." />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {memberships.map((m) => (
                    <Link key={m.id} href={`/orgs/${m.orgId}`}>
                      <Card className="transition hover:border-indigo-300 hover:shadow">
                        <CardBody>
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-slate-900">{m.org.name}</h3>
                            <Badge tone="indigo">{m.role}</Badge>
                          </div>
                          <p className="mt-2 text-sm text-slate-500">
                            {m.org._count.trips} trips · {m.org._count.members} members
                          </p>
                        </CardBody>
                      </Card>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Upcoming trips
              </h2>
              {upcomingTrips.length === 0 ? (
                <EmptyState title="No upcoming trips." />
              ) : (
                <Card>
                  <ul className="divide-y divide-slate-100">
                    {upcomingTrips.map((t) => (
                      <li key={t.id}>
                        <Link
                          href={`/orgs/${t.orgId}/trips/${t.id}`}
                          className="flex items-center justify-between px-5 py-3 hover:bg-slate-50"
                        >
                          <div>
                            <p className="font-medium text-slate-900">{t.name}</p>
                            <p className="text-sm text-slate-500">
                              {t.org.name} · {t.destination}
                            </p>
                          </div>
                          <span className="text-sm text-slate-500">
                            {formatDateRange(t.startDate, t.endDate)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>

            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Open expenses
              </h2>
              {draftExpenses.length === 0 ? (
                <EmptyState title="No draft or rejected expenses." />
              ) : (
                <Card>
                  <ul className="divide-y divide-slate-100">
                    {draftExpenses.map((e) => (
                      <li key={e.id}>
                        <Link
                          href={`/expenses/${e.id}`}
                          className="flex items-center justify-between px-5 py-3 hover:bg-slate-50"
                        >
                          <div>
                            <p className="font-medium text-slate-900">{e.vendor}</p>
                            <p className="text-sm text-slate-500">
                              {e.trip.name} · {e.category}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-medium text-slate-700">
                              {formatCents(e.amountCents, e.currency)}
                            </span>
                            <StatusBadge status={e.status} />
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </section>

          <aside className="space-y-6">
            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-slate-900">New organization</h2>
                <ActionForm action={createOrg} submitLabel="Create organization">
                  <Field label="Organization name">
                    <input name="name" required className={inputClass} placeholder="Acme Corp" />
                  </Field>
                </ActionForm>
              </CardBody>
            </Card>

            {admin && (
              <Card>
                <CardBody>
                  <h2 className="font-semibold text-slate-900">Platform admin</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    You have platform-admin access.
                  </p>
                  <Link
                    href="/admin"
                    className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-500"
                  >
                    Open admin console →
                  </Link>
                </CardBody>
              </Card>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
