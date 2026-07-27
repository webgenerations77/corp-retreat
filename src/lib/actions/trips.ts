"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { TripType, TripRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorize, authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString, optionalString } from "@/lib/actions/helpers";
import { dollarsToCents } from "@/lib/money";

function parseTripType(value: FormDataEntryValue | null): TripType {
  const v = String(value ?? "");
  return v in TripType ? (v as TripType) : TripType.BUSINESS_TRIP;
}

function parseDate(value: FormDataEntryValue | null, field: string): Date {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) throw new Error(`${field} is not a valid date`);
  return d;
}

/**
 * Create a trip. Gate: authorizeOrg(create_trip). The creator becomes the
 * ORGANIZER. Redirects to the new trip on success.
 */
export async function createTrip(orgId: string, formData: FormData) {
  const result = await runAction(async () => {
    const userId = await requireUserId();
    await authorizeOrg(userId, orgId, "create_trip");

    const name = requireString(formData.get("name"), "Trip name");
    const destination = requireString(formData.get("destination"), "Destination");
    const startDate = parseDate(formData.get("startDate"), "Start date");
    const endDate = parseDate(formData.get("endDate"), "End date");
    if (endDate < startDate) throw new Error("End date must be on or after start date");

    const budgetRaw = optionalString(formData.get("budget"));
    const costCenterId = optionalString(formData.get("costCenterId"));

    const trip = await prisma.trip.create({
      data: {
        orgId,
        name,
        destination,
        type: parseTripType(formData.get("type")),
        startDate,
        endDate,
        venueName: optionalString(formData.get("venueName")),
        venueAddress: optionalString(formData.get("venueAddress")),
        eventName: optionalString(formData.get("eventName")),
        registrationConf: optionalString(formData.get("registrationConf")),
        boothNumber: optionalString(formData.get("boothNumber")),
        budgetCents: budgetRaw ? dollarsToCents(budgetRaw) : null,
        costCenterId: costCenterId || null,
        members: { create: { userId, role: TripRole.ORGANIZER } },
      },
      select: { id: true },
    });

    revalidatePath(`/orgs/${orgId}`);
    return trip.id;
  });

  if (result.ok) redirect(`/orgs/${orgId}/trips/${result.data}`);
  return result;
}

/** Update trip details. Gate: authorize(edit_trip). */
export async function updateTrip(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "edit_trip");

    const startDate = parseDate(formData.get("startDate"), "Start date");
    const endDate = parseDate(formData.get("endDate"), "End date");
    if (endDate < startDate) throw new Error("End date must be on or after start date");

    const budgetRaw = optionalString(formData.get("budget"));
    const costCenterId = optionalString(formData.get("costCenterId"));

    await prisma.trip.update({
      where: { id: tripId },
      data: {
        name: requireString(formData.get("name"), "Trip name"),
        destination: requireString(formData.get("destination"), "Destination"),
        type: parseTripType(formData.get("type")),
        startDate,
        endDate,
        venueName: optionalString(formData.get("venueName")),
        venueAddress: optionalString(formData.get("venueAddress")),
        eventName: optionalString(formData.get("eventName")),
        registrationConf: optionalString(formData.get("registrationConf")),
        boothNumber: optionalString(formData.get("boothNumber")),
        budgetCents: budgetRaw ? dollarsToCents(budgetRaw) : null,
        costCenterId: costCenterId || null,
      },
    });

    revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
  });
}

/** Delete a trip. Gate: authorize(delete_trip) (ORGANIZER or org ADMIN). */
export async function deleteTrip(tripId: string) {
  const result = await runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "delete_trip");
    await prisma.trip.delete({ where: { id: tripId } });
    revalidatePath(`/orgs/${orgId}`);
    return orgId;
  });
  if (result.ok) redirect(`/orgs/${result.data}`);
  return result;
}

/** Add an attendee to a trip. Gate: authorize(manage_attendees). */
export async function addAttendee(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "manage_attendees");

    const email = requireString(formData.get("email"), "Email").toLowerCase();
    const role = String(formData.get("role") ?? "") === "ORGANIZER"
      ? TripRole.ORGANIZER
      : TripRole.ATTENDEE;

    // Attendee must be a member of the trip's org.
    const target = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!target) throw new Error("No user with that email");
    const orgMember = await prisma.orgMember.findUnique({
      where: { orgId_userId: { orgId, userId: target.id } },
      select: { id: true },
    });
    if (!orgMember) throw new Error("That user is not a member of this org");

    await prisma.tripMember.upsert({
      where: { tripId_userId: { tripId, userId: target.id } },
      update: { role },
      create: { tripId, userId: target.id, role },
    });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
  });
}

/** Remove an attendee. Gate: authorize(manage_attendees). */
export async function removeAttendee(tripId: string, tripMemberId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "manage_attendees");
    const tm = await prisma.tripMember.findUniqueOrThrow({
      where: { id: tripMemberId },
      select: { tripId: true, role: true },
    });
    if (tm.tripId !== tripId) throw new Error("Attendee not on this trip");
    if (tm.role === TripRole.ORGANIZER) {
      const organizerCount = await prisma.tripMember.count({
        where: { tripId, role: TripRole.ORGANIZER },
      });
      if (organizerCount <= 1) throw new Error("A trip must keep at least one organizer");
    }
    await prisma.tripMember.delete({ where: { id: tripMemberId } });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
  });
}
