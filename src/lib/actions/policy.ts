"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction } from "@/lib/actions/helpers";

function nonNegInt(value: FormDataEntryValue | null, field: string): number {
  const n = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${field} must be a non-negative integer (cents)`);
  return n;
}

/** Update the org's single ExpensePolicy. Gate: manage_policy (ADMIN/FINANCE). */
export async function updatePolicy(orgId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "manage_policy");

    const data = {
      receiptRequiredOverCents: nonNegInt(
        formData.get("receiptRequiredOverCents"),
        "Receipt-required threshold",
      ),
      perDiemRateCents: nonNegInt(formData.get("perDiemRateCents"), "Per-diem rate"),
      maxNightlyLodgingCents: nonNegInt(
        formData.get("maxNightlyLodgingCents"),
        "Max nightly lodging",
      ),
      mileageRateCentsPerMile: nonNegInt(
        formData.get("mileageRateCentsPerMile"),
        "Mileage rate",
      ),
    };

    await prisma.expensePolicy.upsert({
      where: { orgId },
      update: data,
      create: { orgId, ...data },
    });
    revalidatePath(`/orgs/${orgId}/policy`);
  });
}
