import { describe, it, expect } from "vitest";
import { isEligibleApprover, type RoutingContext } from "@/lib/approvals";

const base: RoutingContext = {
  approverMemberId: "mgr1",
  approverRole: "MANAGER",
  approverCostCenterId: "cc1",
  submitterReportsToId: "mgr1",
  submitterCostCenterId: "cc1",
  costCenterHasEligibleManager: true,
};

describe("isEligibleApprover (§5, §7, §16.7)", () => {
  it("allows the submitter's direct manager", () => {
    expect(isEligibleApprover(base)).toBe(true);
  });

  it("rejects a manager who is not the submitter's manager (submitter has a manager)", () => {
    expect(
      isEligibleApprover({ ...base, approverMemberId: "mgr2" }),
    ).toBe(false);
  });

  it("falls back to any MANAGER in the same cost center when submitter has no manager", () => {
    expect(
      isEligibleApprover({
        ...base,
        approverMemberId: "mgr2",
        submitterReportsToId: null,
      }),
    ).toBe(true);
  });

  it("falls back to FINANCE in the same cost center when submitter has no manager", () => {
    expect(
      isEligibleApprover({
        ...base,
        approverMemberId: "fin1",
        approverRole: "FINANCE",
        submitterReportsToId: null,
      }),
    ).toBe(true);
  });

  it("does not allow a cost-center manager in a DIFFERENT cost center", () => {
    expect(
      isEligibleApprover({
        ...base,
        approverMemberId: "mgr2",
        approverCostCenterId: "cc2",
        submitterReportsToId: null,
      }),
    ).toBe(false);
  });

  it("top-manager fallback: any FINANCE may approve when no manager and none in cost center", () => {
    expect(
      isEligibleApprover({
        approverMemberId: "fin9",
        approverRole: "FINANCE",
        approverCostCenterId: "ccX",
        submitterReportsToId: null,
        submitterCostCenterId: "cc1",
        costCenterHasEligibleManager: false,
      }),
    ).toBe(true);
  });

  it("top-manager fallback: ADMIN may approve as last resort", () => {
    expect(
      isEligibleApprover({
        approverMemberId: "adm1",
        approverRole: "ADMIN",
        approverCostCenterId: null,
        submitterReportsToId: null,
        submitterCostCenterId: "cc1",
        costCenterHasEligibleManager: false,
      }),
    ).toBe(true);
  });

  it("does NOT invoke top-manager fallback when a cost-center manager exists", () => {
    // FINANCE elsewhere, submitter has no manager, but cost center HAS a manager.
    expect(
      isEligibleApprover({
        approverMemberId: "fin9",
        approverRole: "FINANCE",
        approverCostCenterId: "ccX",
        submitterReportsToId: null,
        submitterCostCenterId: "cc1",
        costCenterHasEligibleManager: true,
      }),
    ).toBe(false);
  });
});
