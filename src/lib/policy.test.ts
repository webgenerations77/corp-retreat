import { describe, it, expect } from "vitest";
import {
  evaluatePolicy,
  mileageAmountCents,
  perDiemAmountCents,
  type PolicyThresholds,
} from "@/lib/policy";

const policy: PolicyThresholds = {
  receiptRequiredOverCents: 2500,
  perDiemRateCents: 7500,
  maxNightlyLodgingCents: 30000,
  mileageRateCentsPerMile: 67,
};

describe("evaluatePolicy (§7)", () => {
  it("flags a receipt-required expense with no receipt", () => {
    const flags = evaluatePolicy(
      { category: "MEALS", amountCents: 4000, hasReceipt: false },
      policy,
    );
    expect(flags).toContain("RECEIPT_REQUIRED_MISSING");
  });

  it("does not flag when a receipt is attached", () => {
    const flags = evaluatePolicy(
      { category: "MEALS", amountCents: 4000, hasReceipt: true },
      policy,
    );
    expect(flags).not.toContain("RECEIPT_REQUIRED_MISSING");
  });

  it("does not require a receipt at or below the threshold", () => {
    const flags = evaluatePolicy(
      { category: "MEALS", amountCents: 2500, hasReceipt: false },
      policy,
    );
    expect(flags).toEqual([]);
  });

  it("flags lodging over the nightly max", () => {
    const flags = evaluatePolicy(
      { category: "LODGING", amountCents: 35000, hasReceipt: true },
      policy,
    );
    expect(flags).toContain("LODGING_OVER_MAX");
  });

  it("does not flag lodging at the max", () => {
    const flags = evaluatePolicy(
      { category: "LODGING", amountCents: 30000, hasReceipt: true },
      policy,
    );
    expect(flags).not.toContain("LODGING_OVER_MAX");
  });

  it("flags per-diem over the rate", () => {
    const flags = evaluatePolicy(
      { category: "PER_DIEM", amountCents: 8000, hasReceipt: false },
      policy,
    );
    expect(flags).toContain("PER_DIEM_OVER_RATE");
  });

  it("can raise multiple flags at once", () => {
    const flags = evaluatePolicy(
      { category: "LODGING", amountCents: 40000, hasReceipt: false },
      policy,
    );
    expect(flags).toContain("LODGING_OVER_MAX");
    expect(flags).toContain("RECEIPT_REQUIRED_MISSING");
  });
});

describe("mileage & per-diem math (§7)", () => {
  it("computes mileage amount from the policy rate", () => {
    expect(mileageAmountCents(100, policy)).toBe(6700);
  });

  it("rounds fractional miles", () => {
    expect(mileageAmountCents(10.5, policy)).toBe(704); // 703.5 -> 704
  });

  it("returns the full-day per-diem rate", () => {
    expect(perDiemAmountCents(policy)).toBe(7500);
  });
});
