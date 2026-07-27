import { ExpenseCategory } from "@prisma/client";

// Pure policy evaluation (ARCHITECTURE.md §7). ExpensePolicy is a per-org row of
// thresholds — deliberately NOT a rules engine. Policy NEVER blocks submission;
// it only populates flags that the approver sees.

export type PolicyFlag =
  | "RECEIPT_REQUIRED_MISSING"
  | "LODGING_OVER_MAX"
  | "PER_DIEM_OVER_RATE";

export type PolicyThresholds = {
  receiptRequiredOverCents: number;
  perDiemRateCents: number;
  maxNightlyLodgingCents: number;
  mileageRateCentsPerMile: number;
};

export type EvaluableExpense = {
  category: ExpenseCategory;
  amountCents: number;
  hasReceipt: boolean;
};

/**
 * Returns the policy flags an expense violates. Pure and unit-tested.
 */
export function evaluatePolicy(
  expense: EvaluableExpense,
  policy: PolicyThresholds,
): PolicyFlag[] {
  const flags: PolicyFlag[] = [];

  if (
    expense.amountCents > policy.receiptRequiredOverCents &&
    !expense.hasReceipt
  ) {
    flags.push("RECEIPT_REQUIRED_MISSING");
  }

  if (
    expense.category === ExpenseCategory.LODGING &&
    expense.amountCents > policy.maxNightlyLodgingCents
  ) {
    flags.push("LODGING_OVER_MAX");
  }

  if (
    expense.category === ExpenseCategory.PER_DIEM &&
    expense.amountCents > policy.perDiemRateCents
  ) {
    flags.push("PER_DIEM_OVER_RATE");
  }

  return flags;
}

/** MILEAGE amount = miles × policy rate. Pure so per-diem/mileage math lives in one place. */
export function mileageAmountCents(
  miles: number,
  policy: Pick<PolicyThresholds, "mileageRateCentsPerMile">,
): number {
  return Math.round(miles * policy.mileageRateCentsPerMile);
}

/** PER_DIEM amount for a full day. (Partial-day rates are a post-v1 policy addition — §16.8.) */
export function perDiemAmountCents(
  policy: Pick<PolicyThresholds, "perDiemRateCents">,
): number {
  return policy.perDiemRateCents;
}
