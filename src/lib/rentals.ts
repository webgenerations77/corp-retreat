// Rental-car "needs a car" heuristic (ARCHITECTURE.md §9). Pure and conservative
// — false positives are acceptable; it only drives a dismissible nudge card,
// never a blocker. Each clause is unit-tested.

export type CarSignalInput = {
  /** Inbound flights on the trip (someone is flying in). */
  inboundFlightCount: number;
  /** Whether a RentalCar already exists for this attendee on the trip. */
  hasRentalCar: boolean;
  /** Whether the trip has a ground-transport note recorded. */
  hasGroundTransportNote: boolean;
  /**
   * Whether the venue appears far from the arrival airport. v1 proxy: no reliable
   * geocoding, so callers pass a coarse boolean (e.g. venue city != airport metro,
   * or a stored venueDistanceFromAirportKm above a threshold). Kept as a plain
   * input so the distance strategy can improve later without changing this fn.
   */
  venueFarFromAirport: boolean;
  /** Whether the user already dismissed the nudge for this trip. */
  nudgeDismissed: boolean;
};

/**
 * Returns true when the trip likely needs a rental car. Fires only when ALL of:
 *  1. at least one inbound flight, and
 *  2. the venue/lodging appears far from the arrival airport, and
 *  3. no rental car exists for the attendee and no ground-transport note.
 * Suppressed once the nudge has been dismissed.
 */
export function needsCarSignal(input: CarSignalInput): boolean {
  if (input.nudgeDismissed) return false;
  const flyingIn = input.inboundFlightCount > 0;
  const noAlternativeArranged =
    !input.hasRentalCar && !input.hasGroundTransportNote;
  return flyingIn && input.venueFarFromAirport && noAlternativeArranged;
}
