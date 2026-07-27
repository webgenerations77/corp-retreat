"use server";

import { revalidatePath } from "next/cache";
import { ExpenseCategory, ExpenseStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString, optionalString } from "@/lib/actions/helpers";
import { dollarsToCents } from "@/lib/money";

function parseDateTime(value: FormDataEntryValue | null, field: string): Date {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) throw new Error(`${field} is not a valid date/time`);
  return d;
}

/**
 * Add a rental car (§9). Gate: authorize(add_booking). When "record as expense"
 * is on and a cost is set, auto-creates a linked DRAFT Expense (category
 * RENTAL_CAR) and stores its id on RentalCar.expenseId.
 */
export async function addRentalCar(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");

    const costRaw = optionalString(formData.get("cost"));
    const costCents = costRaw ? dollarsToCents(costRaw) : null;
    const createExpense = formData.get("createExpense") === "on";

    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { costCenterId: true },
    });

    await prisma.$transaction(async (tx) => {
      const rental = await tx.rentalCar.create({
        data: {
          tripId,
          userId,
          vendor: requireString(formData.get("vendor"), "Vendor"),
          pickupAt: parseDateTime(formData.get("pickupAt"), "Pickup time"),
          dropoffAt: parseDateTime(formData.get("dropoffAt"), "Dropoff time"),
          pickupLocation: requireString(formData.get("pickupLocation"), "Pickup location"),
          dropoffLocation: optionalString(formData.get("dropoffLocation")),
          confirmationCode: optionalString(formData.get("confirmationCode")),
          costCents,
          loyaltyProgramId: optionalString(formData.get("loyaltyProgramId")),
        },
      });

      if (createExpense && costCents !== null) {
        const expense = await tx.expense.create({
          data: {
            tripId,
            userId,
            costCenterId: trip.costCenterId,
            category: ExpenseCategory.RENTAL_CAR,
            vendor: rental.vendor,
            amountCents: costCents,
            spentAt: rental.pickupAt,
            status: ExpenseStatus.DRAFT,
          },
          select: { id: true },
        });
        await tx.rentalCar.update({
          where: { id: rental.id },
          data: { expenseId: expense.id },
        });
      }
    });

    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
    revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
  });
}

/** Delete a rental car. Gate: authorize(add_booking). */
export async function deleteRentalCar(tripId: string, rentalId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");
    const rental = await prisma.rentalCar.findUniqueOrThrow({
      where: { id: rentalId },
      select: { tripId: true },
    });
    if (rental.tripId !== tripId) throw new Error("Rental not on this trip");
    await prisma.rentalCar.delete({ where: { id: rentalId } });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
  });
}

/** Dismiss the "add a rental car?" nudge for a trip (§9). Gate: add_booking. */
export async function dismissCarNudge(tripId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");
    await prisma.trip.update({
      where: { id: tripId },
      data: { carNudgeDismissed: true },
    });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
  });
}
