"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/session";
import { runAction, requireString, optionalString } from "@/lib/actions/helpers";

/**
 * Upsert the current user's loyalty account (§10). Session-only gate — this is
 * user-scoped data, not org- or trip-scoped.
 */
export async function upsertLoyaltyAccount(formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const programId = requireString(formData.get("programId"), "Program");
    const memberNumber = requireString(formData.get("memberNumber"), "Member number");
    const statusTier = optionalString(formData.get("statusTier"));

    await prisma.userLoyaltyAccount.upsert({
      where: { userId_programId: { userId, programId } },
      update: { memberNumber, statusTier },
      create: { userId, programId, memberNumber, statusTier },
    });
    revalidatePath("/profile");
  });
}

/** Remove a loyalty account. Session-only + ownership. */
export async function removeLoyaltyAccount(accountId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const account = await prisma.userLoyaltyAccount.findUniqueOrThrow({
      where: { id: accountId },
      select: { userId: true },
    });
    if (account.userId !== userId) throw new Error("Not your loyalty account");
    await prisma.userLoyaltyAccount.delete({ where: { id: accountId } });
    revalidatePath("/profile");
  });
}
