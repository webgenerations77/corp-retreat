import { OrgRole } from "@prisma/client";

// Approval routing eligibility (ARCHITECTURE.md §5, §7, §16.7). Pure and
// unit-tested. authorizeOrg(approve_expenses) is checked separately; this
// decides whether a permitted approver is the RIGHT one for a given expense.

export type RoutingContext = {
  /** The approver's OrgMember id. */
  approverMemberId: string;
  approverRole: OrgRole;
  approverCostCenterId: string | null;
  /** The submitter's reportsTo manager (OrgMember id), or null. */
  submitterReportsToId: string | null;
  submitterCostCenterId: string | null;
  /**
   * Whether the submitter's cost center contains at least one MANAGER or
   * FINANCE member (other than the submitter). Drives the top-manager fallback.
   */
  costCenterHasEligibleManager: boolean;
};

/**
 * Routing rules:
 *  1. The submitter's direct reportsTo manager is always eligible.
 *  2. If the submitter has NO manager, any MANAGER/FINANCE in the submitter's
 *     cost center is eligible.
 *  3. Top-manager fallback (§16.7): if the submitter has no manager AND no
 *     MANAGER/FINANCE exists in their cost center, any FINANCE — then any
 *     ADMIN — may action it.
 */
export function isEligibleApprover(ctx: RoutingContext): boolean {
  // 1. Direct manager.
  if (ctx.submitterReportsToId && ctx.approverMemberId === ctx.submitterReportsToId) {
    return true;
  }

  // Fallbacks apply only when the submitter has no manager.
  if (ctx.submitterReportsToId) return false;

  // 2. Cost-center MANAGER / FINANCE.
  const inSameCostCenter =
    ctx.submitterCostCenterId != null &&
    ctx.approverCostCenterId === ctx.submitterCostCenterId;
  if (inSameCostCenter && (ctx.approverRole === OrgRole.MANAGER || ctx.approverRole === OrgRole.FINANCE)) {
    return true;
  }

  // 3. Top-manager fallback.
  if (!ctx.costCenterHasEligibleManager) {
    if (ctx.approverRole === OrgRole.FINANCE || ctx.approverRole === OrgRole.ADMIN) {
      return true;
    }
  }

  return false;
}
