import { requireUserId } from "@/lib/session";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { upsertLoyaltyAccount, removeLoyaltyAccount } from "@/lib/actions/loyalty";
import { TopBar } from "@/components/top-bar";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import {
  Card,
  CardBody,
  PageHeader,
  EmptyState,
  Badge,
  Field,
  inputClass,
  btnDanger,
} from "@/components/ui";

// User profile (ARCHITECTURE.md §10): loyalty accounts, session-scoped.
export default async function ProfilePage() {
  const userId = await requireUserId();
  const session = await auth();

  const [accounts, loyaltyPrograms] = await Promise.all([
    prisma.userLoyaltyAccount.findMany({
      where: { userId },
      include: { program: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.loyaltyProgram.findMany({ orderBy: { kind: "asc" } }),
  ]);

  return (
    <div>
      <TopBar email={session?.user?.email} />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <PageHeader
          title="Profile"
          subtitle={session?.user?.email ?? undefined}
        />

        <div className="grid gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2 space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Loyalty accounts
            </h2>
            {accounts.length === 0 ? (
              <EmptyState
                title="No loyalty accounts yet."
                hint="Add an airline, hotel, or rental car program to get started."
              />
            ) : (
              <Card>
                <ul className="divide-y divide-slate-100">
                  {accounts.map((account) => (
                    <li
                      key={account.id}
                      className="flex items-center justify-between gap-4 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-slate-900">
                            {account.program.name}
                          </p>
                          <Badge tone="indigo">{account.program.kind}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-slate-500">
                          {account.memberNumber}
                          {account.statusTier ? ` · ${account.statusTier}` : ""}
                        </p>
                      </div>
                      <ActionButton
                        action={removeLoyaltyAccount.bind(null, account.id)}
                        className={btnDanger}
                        confirm="Remove this loyalty account?"
                      >
                        Remove
                      </ActionButton>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>

          <aside className="space-y-6">
            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-slate-900">
                  Add loyalty account
                </h2>
                <ActionForm action={upsertLoyaltyAccount} submitLabel="Add account">
                  <div className="space-y-4">
                    <Field label="Program">
                      <select name="programId" required className={inputClass}>
                        {loyaltyPrograms.map((program) => (
                          <option key={program.id} value={program.id}>
                            {`${program.name} (${program.kind})`}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Member number">
                      <input
                        name="memberNumber"
                        required
                        className={inputClass}
                        placeholder="MP123456"
                      />
                    </Field>
                    <Field label="Status tier" hint="Optional, e.g. Gold">
                      <input
                        name="statusTier"
                        className={inputClass}
                        placeholder="Gold"
                      />
                    </Field>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          </aside>
        </div>
      </main>
    </div>
  );
}
