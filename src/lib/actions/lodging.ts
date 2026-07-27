"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString, optionalString } from "@/lib/actions/helpers";
import { dollarsToCents } from "@/lib/money";

function parseDate(value: FormDataEntryValue | null, field: string): Date {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) throw new Error(`${field} is not a valid date`);
  return d;
}

/** Add lodging to a trip (per-attendee). Gate: authorize(add_booking). */
export async function addLodging(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");

    const nightlyRaw = optionalString(formData.get("nightlyRate"));
    const totalRaw = optionalString(formData.get("totalCost"));
    await prisma.lodging.create({
      data: {
        tripId,
        userId,
        name: requireString(formData.get("name"), "Property name"),
        address: optionalString(formData.get("address")),
        checkIn: parseDate(formData.get("checkIn"), "Check-in"),
        checkOut: parseDate(formData.get("checkOut"), "Check-out"),
        confirmationCode: optionalString(formData.get("confirmationCode")),
        nightlyRateCents: nightlyRaw ? dollarsToCents(nightlyRaw) : null,
        totalCostCents: totalRaw ? dollarsToCents(totalRaw) : null,
        loyaltyProgramId: optionalString(formData.get("loyaltyProgramId")),
      },
    });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
  });
}

/** Delete lodging. Gate: authorize(add_booking). */
export async function deleteLodging(tripId: string, lodgingId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");
    const lodging = await prisma.lodging.findUniqueOrThrow({
      where: { id: lodgingId },
      select: { tripId: true },
    });
    if (lodging.tripId !== tripId) throw new Error("Lodging not on this trip");
    await prisma.lodging.delete({ where: { id: lodgingId } });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
  });
}
