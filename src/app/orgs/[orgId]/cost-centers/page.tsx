import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/session";
import { authorizeOrg } from "@/lib/authz";
import {
  createCostCenter,
  updateCostCenter,
  deleteCostCenter,
} from "@/lib/actions/costCenters";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import { InlineForm } from "@/components/inline-form";
import {
  Card,
  CardBody,
  PageHeader,
  Field,
  EmptyState,
  inputClass,
  btnSecondary,
  btnDanger,
} from "@/components/ui";

export default async function CostCentersPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  await authorizeOrg(userId, orgId, "manage_cost_centers");

  const costCenters = await prisma.costCenter.findMany({
    where: { orgId },
    orderBy: { code: "asc" },
  });

  return (
    <div>
      <PageHeader
        title="Cost centers"
        subtitle="Codes used to classify trips and expenses in exports."
      />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {costCenters.length === 0 ? (
            <EmptyState
              title="No cost centers yet"
              hint="Create one to start classifying expenses."
            />
          ) : (
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {costCenters.map((cc) => (
                      <tr key={cc.id}>
                        <td className="px-4 py-3" colSpan={2}>
                          <InlineForm
                            action={updateCostCenter.bind(null, orgId, cc.id)}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <input
                              name="name"
                              defaultValue={cc.name}
                              required
                              className={`${inputClass} max-w-xs py-1`}
                            />
                            <input
                              name="code"
                              defaultValue={cc.code}
                              required
                              className={`${inputClass} max-w-[10rem] py-1`}
                            />
                            <button className={`${btnSecondary} px-2 py-1`}>Save</button>
                          </InlineForm>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <ActionButton
                            action={deleteCostCenter.bind(null, orgId, cc.id)}
                            className={btnDanger}
                            confirm={`Delete cost center ${cc.code}?`}
                          >
                            Delete
                          </ActionButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <aside>
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-slate-900">New cost center</h2>
              <ActionForm action={createCostCenter.bind(null, orgId)} submitLabel="Create">
                <div className="space-y-3">
                  <Field label="Name">
                    <input name="name" required className={inputClass} placeholder="Engineering" />
                  </Field>
                  <Field label="Code" hint="e.g. ENG-100">
                    <input name="code" required className={inputClass} placeholder="ENG-100" />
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
