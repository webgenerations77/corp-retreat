import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorize, AuthzError, tripRoleCan } from "@/lib/authz";
import { needsCarSignal } from "@/lib/rentals";
import { addAttendee, removeAttendee } from "@/lib/actions/trips";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import { TripSummary } from "@/components/trip-summary";
import { CarNudge } from "@/components/car-nudge";
import {
  Card,
  CardBody,
  PageHeader,
  Badge,
  Field,
  inputClass,
  btnDanger,
  LinkButton,
} from "@/components/ui";
import { formatDateRange } from "@/lib/format";
import { formatCents } from "@/lib/money";

export default async function TripOverviewPage({
  params,
}: {
  params: Promise<{ orgId: string; tripId: string }>;
}) {
  const { orgId, tripId } = await params;
  const userId = await requireUserId();

  let access;
  try {
    access = await authorize(userId, tripId, "view_trip");
  } catch (err) {
    if (err instanceof AuthzError) redirect(`/orgs/${orgId}`);
    throw err;
  }

  const trip = await prisma.trip.findUniqueOrThrow({
    where: { id: tripId },
    include: {
      costCenter: true,
      members: { include: { user: true }, orderBy: { role: "asc" } },
      flights: true,
      rentalCars: true,
      expenses: { select: { amountCents: true, status: true } },
    },
  });

  const canManageAttendees =
    access.via === "INHERITED_ORG" || tripRoleCan(access.via, "manage_attendees");
  const canEdit = access.via === "INHERITED_ORG" || tripRoleCan(access.via, "edit_trip");

  const committed = trip.expenses
    .filter((e) => e.status !== "DRAFT" && e.status !== "REJECTED")
    .reduce((sum, e) => sum + e.amountCents, 0);

  const showCarNudge = needsCarSignal({
    inboundFlightCount: trip.flights.length,
    hasRentalCar: trip.rentalCars.some((r) => r.userId === userId),
    hasGroundTransportNote: false,
    venueFarFromAirport: Boolean(trip.venueAddress || trip.venueName),
    nudgeDismissed: trip.carNudgeDismissed,
  });

  const base = `/orgs/${orgId}/trips/${tripId}`;

  return (
    <div>
      <PageHeader
        title={trip.name}
        subtitle={`${trip.type.replace("_", " ")} · ${trip.destination}`}
        action={
          <div className="flex gap-2">
            <LinkButton href={`${base}/travel`} variant="secondary">
              Travel
            </LinkButton>
            <LinkButton href={`${base}/expenses`} variant="secondary">
              Expenses
            </LinkButton>
            <LinkButton href={`${base}/expenses/new`}>Add expense</LinkButton>
          </div>
        }
      />

      {showCarNudge && (
        <div className="mb-6">
          <CarNudge tripId={tripId} travelHref={`${base}/travel`} />
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardBody>
              <h2 className="mb-4 font-semibold text-slate-900">Trip details</h2>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <Detail label="Dates" value={formatDateRange(trip.startDate, trip.endDate)} />
                <Detail label="Destination" value={trip.destination} />
                <Detail label="Venue" value={trip.venueName ?? "—"} />
                <Detail label="Venue address" value={trip.venueAddress ?? "—"} />
                <Detail label="Event" value={trip.eventName ?? "—"} />
                <Detail label="Registration" value={trip.registrationConf ?? "—"} />
                <Detail label="Booth" value={trip.boothNumber ?? "—"} />
                <Detail label="Cost center" value={trip.costCenter ? `${trip.costCenter.name} (${trip.costCenter.code})` : "—"} />
              </dl>
              {canEdit && (
                <div className="mt-4">
                  <Link href={`${base}/edit`} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
                    Edit trip →
                  </Link>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Budget vs. actual</h2>
              </div>
              <div className="flex items-baseline gap-6">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">Committed</p>
                  <p className="text-2xl font-semibold text-slate-900">{formatCents(committed)}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">Budget</p>
                  <p className="text-2xl font-semibold text-slate-500">
                    {trip.budgetCents != null ? formatCents(trip.budgetCents) : "—"}
                  </p>
                </div>
              </div>
              {trip.budgetCents != null && (
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full ${committed > trip.budgetCents ? "bg-rose-500" : "bg-indigo-500"}`}
                    style={{ width: `${Math.min(100, (committed / trip.budgetCents) * 100)}%` }}
                  />
                </div>
              )}
              <div className="mt-5">
                <TripSummary tripId={tripId} />
              </div>
            </CardBody>
          </Card>
        </div>

        <aside>
          <Card>
            <CardBody>
              <h2 className="mb-3 font-semibold text-slate-900">Attendees</h2>
              <ul className="space-y-2">
                {trip.members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className="text-slate-800">{m.user.name ?? m.user.email}</span>{" "}
                      <Badge tone={m.role === "ORGANIZER" ? "indigo" : "slate"}>{m.role}</Badge>
                    </div>
                    {canManageAttendees && (
                      <ActionButton
                        action={removeAttendee.bind(null, tripId, m.id)}
                        className="text-xs text-rose-600 hover:text-rose-800"
                        confirm={`Remove ${m.user.email}?`}
                      >
                        Remove
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ul>
              {canManageAttendees && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <ActionForm action={addAttendee.bind(null, tripId)} submitLabel="Add attendee">
                    <div className="space-y-2">
                      <Field label="Email">
                        <input name="email" type="email" required className={inputClass} placeholder="member@acme.test" />
                      </Field>
                      <Field label="Role">
                        <select name="role" className={inputClass} defaultValue="ATTENDEE">
                          <option value="ATTENDEE">Attendee</option>
                          <option value="ORGANIZER">Organizer</option>
                        </select>
                      </Field>
                    </div>
                  </ActionForm>
                </div>
              )}
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{value}</dd>
    </div>
  );
}
