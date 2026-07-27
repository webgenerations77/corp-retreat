import { AuthzError } from "@/lib/authz";

// Shared helpers for server actions. Actions return an ActionResult so forms can
// render errors without throwing across the RSC boundary; authz/validation
// failures are normalized here.

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

/**
 * Wraps an action body so AuthzError and validation errors become clean
 * ActionResults instead of unhandled exceptions.
 */
export async function runAction<T>(
  fn: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (err) {
    if (err instanceof AuthzError) {
      return fail(err.message);
    }
    if (err instanceof Error) {
      return fail(err.message);
    }
    return fail("Something went wrong");
  }
}

export function requireString(value: FormDataEntryValue | null, field: string): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) throw new Error(`${field} is required`);
  return s;
}

export function optionalString(value: FormDataEntryValue | null): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  return s || null;
}
