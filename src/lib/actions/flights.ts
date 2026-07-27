"use server";

import { revalidatePath } from "next/cache";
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

/** Add a flight to a trip (per-attendee). Gate: authorize(add_booking). */
export async function addFlight(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");

    const costRaw = optionalString(formData.get("cost"));
    await prisma.flight.create({
      data: {
        tripId,
        userId, // booking belongs to the current attendee
        airline: requireString(formData.get("airline"), "Airline"),
        flightNumber: requireString(formData.get("flightNumber"), "Flight number"),
        departAirport: requireString(formData.get("departAirport"), "Departure airport").toUpperCase(),
        arriveAirport: requireString(formData.get("arriveAirport"), "Arrival airport").toUpperCase(),
        departAt: parseDateTime(formData.get("departAt"), "Departure time"),
        arriveAt: parseDateTime(formData.get("arriveAt"), "Arrival time"),
        confirmationCode: optionalString(formData.get("confirmationCode")),
        costCents: costRaw ? dollarsToCents(costRaw) : null,
        loyaltyProgramId: optionalString(formData.get("loyaltyProgramId")),
      },
    });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
  });
}

/** Delete a flight. Gate: authorize(add_booking) + ownership. */
export async function deleteFlight(tripId: string, flightId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "add_booking");
    const flight = await prisma.flight.findUniqueOrThrow({
      where: { id: flightId },
      select: { tripId: true, userId: true },
    });
    if (flight.tripId !== tripId) throw new Error("Flight not on this trip");
    await prisma.flight.delete({ where: { id: flightId } });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/travel`);
  });
}
