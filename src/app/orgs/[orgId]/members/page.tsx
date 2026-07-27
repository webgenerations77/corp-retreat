import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import {
  inviteMember,
  setRole,
  setReportsTo,
  setMemberCostCenter,
  removeMember,
} from "@/lib/actions/orgMembers";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import { InlineForm } from "@/components/inline-form";
import { Card, CardBody, PageHeader, Field, inputClass, btnSecondary, btnDanger } from "@/components/ui";
import { OrgRole } from "@prisma/client";

export default async function MembersPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  await authorizeOrg(userId, orgId, "manage_members");

  const [members, costCenters] = await Promise.all([
    prisma.orgMember.findMany({
      where: { orgId },
      include: { user: true, costCenter: true, reportsTo: { include: { user: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.costCenter.findMany({ where: { orgId }, orderBy: { code: "asc" } }),
  ]);

  return (
    <div>
      <PageHeader title="Members" subtitle="Roles, reporting lines, and cost centers." />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Reports to</th>
                    <th className="px-4 py-3">Cost center</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{m.user.name ?? m.user.email}</div>
                        <div className="text-xs text-slate-400">{m.user.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <InlineForm action={setRole.bind(null, orgId, m.id)} className="flex items-center gap-1">
                          <select name="role" defaultValue={m.role} className={`${inputClass} py-1`}>
                            {Object.values(OrgRole).map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <button className={`${btnSecondary} px-2 py-1`}>Save</button>
                        </InlineForm>
                      </td>
                      <td className="px-4 py-3">
                        <InlineForm action={setReportsTo.bind(null, orgId, m.id)} className="flex items-center gap-1">
                          <select name="managerId" defaultValue={m.reportsToId ?? ""} className={`${inputClass} py-1`}>
                            <option value="">— none —</option>
                            {members
                              .filter((x) => x.id !== m.id)
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.user.name ?? x.user.email}
                                </option>
                              ))}
                          </select>
                          <button className={`${btnSecondary} px-2 py-1`}>Save</button>
                        </InlineForm>
                      </td>
                      <td className="px-4 py-3">
                        <InlineForm action={setMemberCostCenter.bind(null, orgId, m.id)} className="flex items-center gap-1">
                          <select name="costCenterId" defaultValue={m.costCenterId ?? ""} className={`${inputClass} py-1`}>
                            <option value="">— none —</option>
                            {costCenters.map((cc) => (
                              <option key={cc.id} value={cc.id}>
                                {cc.code}
                              </option>
                            ))}
                          </select>
                          <button className={`${btnSecondary} px-2 py-1`}>Save</button>
                        </InlineForm>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ActionButton
                          action={removeMember.bind(null, orgId, m.id)}
                          className={btnDanger}
                          confirm={`Remove ${m.user.email} from the org?`}
                        >
                          Remove
                        </ActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <aside>
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-slate-900">Invite member</h2>
              <ActionForm action={inviteMember.bind(null, orgId)} submitLabel="Invite">
                <div className="space-y-3">
                  <Field label="Email" hint="They claim the invite on first sign-in.">
                    <input name="email" type="email" required className={inputClass} placeholder="person@acme.test" />
                  </Field>
                  <Field label="Role">
                    <select name="role" className={inputClass} defaultValue={OrgRole.TRAVELER}>
                      {Object.values(OrgRole).map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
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
