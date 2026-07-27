"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString } from "@/lib/actions/helpers";

/** Create a cost center. Gate: manage_cost_centers (ADMIN/FINANCE). */
export async function createCostCenter(orgId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "manage_cost_centers");

    const name = requireString(formData.get("name"), "Name");
    const code = requireString(formData.get("code"), "Code").toUpperCase();

    await prisma.costCenter.create({ data: { orgId, name, code } });
    revalidatePath(`/orgs/${orgId}/cost-centers`);
  });
}

/** Rename / recode a cost center. Gate: manage_cost_centers. */
export async function updateCostCenter(
  orgId: string,
  costCenterId: string,
  formData: FormData,
) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "manage_cost_centers");

    const cc = await prisma.costCenter.findUniqueOrThrow({
      where: { id: costCenterId },
      select: { orgId: true },
    });
    if (cc.orgId !== orgId) throw new Error("Cost center not in this org");

    const name = requireString(formData.get("name"), "Name");
    const code = requireString(formData.get("code"), "Code").toUpperCase();

    await prisma.costCenter.update({
      where: { id: costCenterId },
      data: { name, code },
    });
    revalidatePath(`/orgs/${orgId}/cost-centers`);
  });
}

/** Delete a cost center. Gate: manage_cost_centers. */
export async function deleteCostCenter(orgId: string, costCenterId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "manage_cost_centers");

    const cc = await prisma.costCenter.findUniqueOrThrow({
      where: { id: costCenterId },
      select: { orgId: true },
    });
    if (cc.orgId !== orgId) throw new Error("Cost center not in this org");

    await prisma.costCenter.delete({ where: { id: costCenterId } });
    revalidatePath(`/orgs/${orgId}/cost-centers`);
  });
}
