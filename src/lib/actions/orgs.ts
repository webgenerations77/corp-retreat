"use server";

import { revalidatePath } from "next/cache";
import { OrgRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString } from "@/lib/actions/helpers";

const DEFAULT_AI_BUDGET_CENTS = Number(process.env.ORG_AI_BUDGET_CENTS ?? "500");

/**
 * Create an organization. Session-only gate (any authenticated user can start an
 * org). The creator becomes the founding ADMIN and a default ExpensePolicy is
 * created (one policy per org, §6).
 */
export async function createOrg(formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const name = requireString(formData.get("name"), "Organization name");

    const org = await prisma.organization.create({
      data: {
        name,
        aiBudgetCents: Number.isFinite(DEFAULT_AI_BUDGET_CENTS)
          ? DEFAULT_AI_BUDGET_CENTS
          : 500,
        members: {
          create: { userId, role: OrgRole.ADMIN },
        },
        policies: {
          create: {}, // schema defaults define the starting thresholds
        },
      },
      select: { id: true },
    });

    revalidatePath("/dashboard");
    return org.id;
  });
}

/**
 * Update org settings (AI budget). Gate: manage_org_settings (ADMIN only).
 */
export async function updateOrgSettings(orgId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "manage_org_settings");

    const raw = formData.get("aiBudgetCents");
    const aiBudgetCents = Number.parseInt(String(raw ?? ""), 10);
    if (!Number.isFinite(aiBudgetCents) || aiBudgetCents < 0) {
      throw new Error("AI budget must be a non-negative integer (cents)");
    }

    await prisma.organization.update({
      where: { id: orgId },
      data: { aiBudgetCents },
    });

    revalidatePath(`/orgs/${orgId}`);
  });
}
