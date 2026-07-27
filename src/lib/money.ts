// Money is stored as integer cents everywhere (ARCHITECTURE.md §4.4). These
// helpers are the ONLY place cents↔display conversion happens.

export function formatCents(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

/** Parse a user-entered dollar amount (e.g. "42.50") into integer cents. */
export function dollarsToCents(input: string | number): number {
  const n = typeof input === "number" ? input : Number.parseFloat(input);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}
