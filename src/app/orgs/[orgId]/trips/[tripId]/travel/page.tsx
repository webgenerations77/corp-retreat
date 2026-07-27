import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorize, AuthzError } from "@/lib/authz";
import { addFlight, deleteFlight } from "@/lib/actions/flights";
import { addLodging, deleteLodging } from "@/lib/actions/lodging";
import { addRentalCar, deleteRentalCar } from "@/lib/actions/rentals";
import { ActionForm } from "@/components/action-form";
import { ActionButton } from "@/components/action-button";
import { Card, CardBody, PageHeader, EmptyState, Badge, Field, inputClass, btnDanger } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { LoyaltyKind } from "@prisma/client";

export default async function TravelPage({
  params,
}: {
  params: Promise<{ orgId: string; tripId: string }>;
}) {
  const { orgId, tripId } = await params;
  const userId = await requireUserId();

  try {
    await authorize(userId, tripId, "view_trip");
  } catch (err) {
    if (err instanceof AuthzError) redirect(`/orgs/${orgId}`);
    throw err;
  }

  const [trip, programs, loyaltyAccounts] = await Promise.all([
    prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      include: {
        flights: { orderBy: { departAt: "asc" } },
        lodgings: { orderBy: { checkIn: "asc" } },
        rentalCars: { orderBy: { pickupAt: "asc" } },
      },
    }),
    prisma.loyaltyProgram.findMany({ orderBy: { kind: "asc" } }),
    prisma.userLoyaltyAccount.findMany({ where: { userId }, include: { program: true } }),
  ]);

  const programName = new Map(programs.map((p) => [p.id, p.name]));
  const myProgramIds = new Set(loyaltyAccounts.map((a) => a.programId));
  const airlinePrograms = programs.filter((p) => p.kind === LoyaltyKind.AIRLINE);
  const hotelPrograms = programs.filter((p) => p.kind === LoyaltyKind.HOTEL);
  const carPrograms = programs.filter((p) => p.kind === LoyaltyKind.RENTAL_CAR);

  function LoyaltySelect({ options }: { options: typeof programs }) {
    return (
      <select name="loyaltyProgramId" className={inputClass} defaultValue="">
        <option value="">— no loyalty program —</option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {myProgramIds.has(p.id) ? " ★" : ""}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div>
      <PageHeader title={`Travel — ${trip.name}`} subtitle="Flights, lodging, and rental cars (per attendee)." />

      <div className="space-y-8">
        {/* Flights */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Flights</h2>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              {trip.flights.length === 0 ? (
                <EmptyState title="No flights recorded." />
              ) : (
                trip.flights.map((f) => (
                  <Card key={f.id}>
                    <CardBody className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">
                          {f.airline} {f.flightNumber} · {f.departAirport} → {f.arriveAirport}
                        </p>
                        <p className="text-sm text-slate-500">
                          {formatDateTime(f.departAt)} → {formatDateTime(f.arriveAt)}
                          {f.confirmationCode ? ` · ${f.confirmationCode}` : ""}
                        </p>
                        {f.loyaltyProgramId && (
                          <Badge tone="blue">{programName.get(f.loyaltyProgramId)}</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {f.costCents != null && (
                          <span className="text-sm font-medium text-slate-700">{formatCents(f.costCents)}</span>
                        )}
                        <ActionButton action={deleteFlight.bind(null, tripId, f.id)} className={btnDanger} confirm="Delete flight?">
                          Delete
                        </ActionButton>
                      </div>
                    </CardBody>
                  </Card>
                ))
              )}
            </div>
            <Card>
              <CardBody>
                <h3 className="mb-3 font-semibold text-slate-900">Add flight</h3>
                <ActionForm action={addFlight.bind(null, tripId)} submitLabel="Add flight">
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Airline"><input name="airline" required className={inputClass} /></Field>
                      <Field label="Flight #"><input name="flightNumber" required className={inputClass} /></Field>
                      <Field label="From (IATA)"><input name="departAirport" required maxLength={4} className={inputClass} placeholder="SFO" /></Field>
                      <Field label="To (IATA)"><input name="arriveAirport" required maxLength={4} className={inputClass} placeholder="LAS" /></Field>
                      <Field label="Departs"><input name="departAt" type="datetime-local" required className={inputClass} /></Field>
                      <Field label="Arrives"><input name="arriveAt" type="datetime-local" required className={inputClass} /></Field>
                    </div>
                    <Field label="Confirmation"><input name="confirmationCode" className={inputClass} /></Field>
                    <Field label="Cost (USD)"><input name="cost" type="number" step="0.01" min="0" className={inputClass} /></Field>
                    <Field label="Loyalty program"><LoyaltySelect options={airlinePrograms} /></Field>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          </div>
        </section>

        {/* Lodging */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Lodging</h2>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              {trip.lodgings.length === 0 ? (
                <EmptyState title="No lodging recorded." />
              ) : (
                trip.lodgings.map((l) => (
                  <Card key={l.id}>
                    <CardBody className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">{l.name}</p>
                        <p className="text-sm text-slate-500">
                          {formatDateTime(l.checkIn)} → {formatDateTime(l.checkOut)}
                          {l.address ? ` · ${l.address}` : ""}
                        </p>
                        {l.loyaltyProgramId && <Badge tone="blue">{programName.get(l.loyaltyProgramId)}</Badge>}
                      </div>
                      <div className="flex items-center gap-3">
                        {l.totalCostCents != null && (
                          <span className="text-sm font-medium text-slate-700">{formatCents(l.totalCostCents)}</span>
                        )}
                        <ActionButton action={deleteLodging.bind(null, tripId, l.id)} className={btnDanger} confirm="Delete lodging?">
                          Delete
                        </ActionButton>
                      </div>
                    </CardBody>
                  </Card>
                ))
              )}
            </div>
            <Card>
              <CardBody>
                <h3 className="mb-3 font-semibold text-slate-900">Add lodging</h3>
                <ActionForm action={addLodging.bind(null, tripId)} submitLabel="Add lodging">
                  <div className="space-y-2">
                    <Field label="Property name"><input name="name" required className={inputClass} /></Field>
                    <Field label="Address"><input name="address" className={inputClass} /></Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Check-in"><input name="checkIn" type="date" required className={inputClass} /></Field>
                      <Field label="Check-out"><input name="checkOut" type="date" required className={inputClass} /></Field>
                    </div>
                    <Field label="Confirmation"><input name="confirmationCode" className={inputClass} /></Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Nightly (USD)"><input name="nightlyRate" type="number" step="0.01" min="0" className={inputClass} /></Field>
                      <Field label="Total (USD)"><input name="totalCost" type="number" step="0.01" min="0" className={inputClass} /></Field>
                    </div>
                    <Field label="Loyalty program"><LoyaltySelect options={hotelPrograms} /></Field>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          </div>
        </section>

        {/* Rental cars */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Rental cars</h2>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              {trip.rentalCars.length === 0 ? (
                <EmptyState title="No rental cars recorded." />
              ) : (
                trip.rentalCars.map((r) => (
                  <Card key={r.id}>
                    <CardBody className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">{r.vendor}</p>
                        <p className="text-sm text-slate-500">
                          {formatDateTime(r.pickupAt)} → {formatDateTime(r.dropoffAt)} · {r.pickupLocation}
                        </p>
                        <div className="mt-1 flex gap-1">
                          {r.loyaltyProgramId && <Badge tone="blue">{programName.get(r.loyaltyProgramId)}</Badge>}
                          {r.expenseId && <Badge tone="green">Linked expense</Badge>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {r.costCents != null && (
                          <span className="text-sm font-medium text-slate-700">{formatCents(r.costCents)}</span>
                        )}
                        <ActionButton action={deleteRentalCar.bind(null, tripId, r.id)} className={btnDanger} confirm="Delete rental car?">
                          Delete
                        </ActionButton>
                      </div>
                    </CardBody>
                  </Card>
                ))
              )}
            </div>
            <Card>
              <CardBody>
                <h3 className="mb-3 font-semibold text-slate-900">Add rental car</h3>
                <ActionForm action={addRentalCar.bind(null, tripId)} submitLabel="Add rental car">
                  <div className="space-y-2">
                    <Field label="Vendor"><input name="vendor" required className={inputClass} placeholder="Hertz" /></Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Pickup"><input name="pickupAt" type="datetime-local" required className={inputClass} /></Field>
                      <Field label="Dropoff"><input name="dropoffAt" type="datetime-local" required className={inputClass} /></Field>
                    </div>
                    <Field label="Pickup location"><input name="pickupLocation" required className={inputClass} /></Field>
                    <Field label="Dropoff location"><input name="dropoffLocation" className={inputClass} /></Field>
                    <Field label="Confirmation"><input name="confirmationCode" className={inputClass} /></Field>
                    <Field label="Cost (USD)"><input name="cost" type="number" step="0.01" min="0" className={inputClass} /></Field>
                    <Field label="Loyalty program"><LoyaltySelect options={carPrograms} /></Field>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" name="createExpense" className="rounded border-slate-300" />
                      Record as a draft expense
                    </label>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          </div>
        </section>
      </div>
    </div>
  );
}
