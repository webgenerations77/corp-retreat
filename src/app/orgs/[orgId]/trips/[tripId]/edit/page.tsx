import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorize, AuthzError } from "@/lib/authz";
import { updateTrip, deleteTrip } from "@/lib/actions/trips";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import { Card, CardBody, PageHeader, Field, inputClass, btnDanger } from "@/components/ui";
import { toDateInputValue } from "@/lib/format";
import { centsToDollars } from "@/lib/money";
import { TripType } from "@prisma/client";

export default async function EditTripPage({
  params,
}: {
  params: Promise<{ orgId: string; tripId: string }>;
}) {
  const { orgId, tripId } = await params;
  const userId = await requireUserId();

  try {
    await authorize(userId, tripId, "edit_trip");
  } catch (err) {
    if (err instanceof AuthzError) redirect(`/orgs/${orgId}/trips/${tripId}`);
    throw err;
  }

  const [trip, costCenters] = await Promise.all([
    prisma.trip.findUniqueOrThrow({ where: { id: tripId } }),
    prisma.costCenter.findMany({ where: { orgId }, orderBy: { code: "asc" } }),
  ]);

  return (
    <div>
      <PageHeader title={`Edit ${trip.name}`} subtitle="Update trip details, venue, budget, and cost center." />
      <div className="max-w-2xl">
        <Card>
          <CardBody>
            <ActionForm action={updateTrip.bind(null, tripId)} submitLabel="Save changes">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <Field label="Name">
                    <input name="name" required defaultValue={trip.name} className={inputClass} />
                  </Field>
                </div>
                <Field label="Type">
                  <select name="type" className={inputClass} defaultValue={trip.type}>
                    {Object.values(TripType).map((t) => (
                      <option key={t} value={t}>
                        {t.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Destination">
                  <input name="destination" required defaultValue={trip.destination} className={inputClass} />
                </Field>
                <Field label="Start">
                  <input name="startDate" type="date" required defaultValue={toDateInputValue(trip.startDate)} className={inputClass} />
                </Field>
                <Field label="End">
                  <input name="endDate" type="date" required defaultValue={toDateInputValue(trip.endDate)} className={inputClass} />
                </Field>
                <Field label="Venue name">
                  <input name="venueName" defaultValue={trip.venueName ?? ""} className={inputClass} />
                </Field>
                <Field label="Venue address">
                  <input name="venueAddress" defaultValue={trip.venueAddress ?? ""} className={inputClass} />
                </Field>
                <Field label="Event name">
                  <input name="eventName" defaultValue={trip.eventName ?? ""} className={inputClass} />
                </Field>
                <Field label="Registration conf.">
                  <input name="registrationConf" defaultValue={trip.registrationConf ?? ""} className={inputClass} />
                </Field>
                <Field label="Booth number">
                  <input name="boothNumber" defaultValue={trip.boothNumber ?? ""} className={inputClass} />
                </Field>
                <Field label="Cost center">
                  <select name="costCenterId" className={inputClass} defaultValue={trip.costCenterId ?? ""}>
                    <option value="">— none —</option>
                    {costCenters.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.name} ({cc.code})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Budget (USD)">
                  <input
                    name="budget"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={trip.budgetCents != null ? centsToDollars(trip.budgetCents) : ""}
                    className={inputClass}
                  />
                </Field>
              </div>
            </ActionForm>
          </CardBody>
        </Card>

        <div className="mt-6">
          <ActionButton
            action={deleteTrip.bind(null, tripId)}
            className={btnDanger}
            confirm="Delete this trip and all its bookings and expenses? This cannot be undone."
          >
            Delete trip
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
