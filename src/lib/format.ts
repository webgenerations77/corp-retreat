// Display formatting helpers (dates; money lives in money.ts).

export function formatDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateRange(start: Date, end: Date): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function formatDateTime(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

/** For <input type="date"> default values. */
export function toDateInputValue(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** For <input type="datetime-local"> default values. */
export function toDateTimeInputValue(d: Date): string {
  return d.toISOString().slice(0, 16);
}
