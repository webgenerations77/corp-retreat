"use client";

import { useActionState } from "react";
import type { ReactNode } from "react";

type Result = { ok: true; data: unknown } | { ok: false; error: string };

/**
 * Compact form wrapper for inline controls (a select + a small Save button that
 * the caller supplies as children). Adapts a server action returning
 * ActionResult to the form-action signature and surfaces errors inline.
 */
export function InlineForm({
  action,
  children,
  className = "",
}: {
  action: (formData: FormData) => Promise<Result>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState<Result | null, FormData>(
    async (_prev, formData) => action(formData),
    null,
  );
  return (
    <form action={formAction} className={className}>
      {children}
      {state && !state.ok && (
        <span className="ml-2 text-xs text-rose-600">{state.error}</span>
      )}
    </form>
  );
}
