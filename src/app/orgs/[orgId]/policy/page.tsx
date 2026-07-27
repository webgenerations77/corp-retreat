import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/session";
import { authorizeOrg } from "@/lib/authz";
import { updatePolicy } from "@/lib/actions/policy";
import { ActionForm } from "@/components/action-form";
import { Card, CardBody, PageHeader, Field, inputClass } from "@/components/ui";
import { formatCents } from "@/lib/money";

const DEFAULTS = {
  receiptRequiredOverCents: 2500,
  perDiemRateCents: 7500,
  maxNightlyLodgingCents: 30000,
  mileageRateCentsPerMile: 67,
};

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  await authorizeOrg(userId, orgId, "manage_policy");

  const policy = await prisma.expensePolicy.findUnique({ where: { orgId } });

  const receiptRequiredOverCents =
    policy?.receiptRequiredOverCents ?? DEFAULTS.receiptRequiredOverCents;
  const perDiemRateCents = policy?.perDiemRateCents ?? DEFAULTS.perDiemRateCents;
  const maxNightlyLodgingCents =
    policy?.maxNightlyLodgingCents ?? DEFAULTS.maxNightlyLodgingCents;
  const mileageRateCentsPerMile =
    policy?.mileageRateCentsPerMile ?? DEFAULTS.mileageRateCentsPerMile;

  return (
    <div>
      <PageHeader
        title="Expense policy"
        subtitle="Thresholds are stored as integer cents. These flags never block submission — they only inform approvers."
      />

      <Card>
        <CardBody>
          <ActionForm action={updatePolicy.bind(null, orgId)} submitLabel="Save policy">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Receipt required over (cents)"
                hint={`= ${formatCents(receiptRequiredOverCents)}`}
              >
                <input
                  name="receiptRequiredOverCents"
                  type="number"
                  step="1"
                  min="0"
                  defaultValue={receiptRequiredOverCents}
                  className={inputClass}
                />
              </Field>
              <Field
                label="Per-diem rate (cents)"
                hint={`= ${formatCents(perDiemRateCents)} / day`}
              >
                <input
                  name="perDiemRateCents"
                  type="number"
                  step="1"
                  min="0"
                  defaultValue={perDiemRateCents}
                  className={inputClass}
                />
              </Field>
              <Field
                label="Max nightly lodging (cents)"
                hint={`= ${formatCents(maxNightlyLodgingCents)} / night`}
              >
                <input
                  name="maxNightlyLodgingCents"
                  type="number"
                  step="1"
                  min="0"
                  defaultValue={maxNightlyLodgingCents}
                  className={inputClass}
                />
              </Field>
              <Field
                label="Mileage rate (cents per mile)"
                hint={`= ${formatCents(mileageRateCentsPerMile)} / mile`}
              >
                <input
                  name="mileageRateCentsPerMile"
                  type="number"
                  step="1"
                  min="0"
                  defaultValue={mileageRateCentsPerMile}
                  className={inputClass}
                />
              </Field>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
