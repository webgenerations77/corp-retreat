import { describe, it, expect } from "vitest";
import { needsCarSignal, type CarSignalInput } from "@/lib/rentals";

const base: CarSignalInput = {
  inboundFlightCount: 1,
  hasRentalCar: false,
  hasGroundTransportNote: false,
  venueFarFromAirport: true,
  nudgeDismissed: false,
};

describe("needsCarSignal (§9)", () => {
  it("fires when all clauses are met", () => {
    expect(needsCarSignal(base)).toBe(true);
  });

  it("does not fire without an inbound flight", () => {
    expect(needsCarSignal({ ...base, inboundFlightCount: 0 })).toBe(false);
  });

  it("does not fire when the venue is near the airport", () => {
    expect(needsCarSignal({ ...base, venueFarFromAirport: false })).toBe(false);
  });

  it("does not fire when a rental car already exists", () => {
    expect(needsCarSignal({ ...base, hasRentalCar: true })).toBe(false);
  });

  it("does not fire when ground transport is already noted", () => {
    expect(needsCarSignal({ ...base, hasGroundTransportNote: true })).toBe(false);
  });

  it("is suppressed once dismissed", () => {
    expect(needsCarSignal({ ...base, nudgeDismissed: true })).toBe(false);
  });
});
