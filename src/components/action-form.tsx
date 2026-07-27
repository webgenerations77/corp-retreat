"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { btnPrimary } from "@/components/ui";

type Result = { ok: true; data: unknown } | { ok: false; error: string };

function SubmitButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={btnPrimary}>
      {pending ? "Working…" : children}
    </button>
  );
}

/**
 * Wraps a server action returning an ActionResult so field-level forms can show
 * validation/authz errors inline. Actions that redirect on success still work
 * (the redirect propagates through the action state).
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  className = "",
}: {
  action: (formData: FormData) => Promise<Result>;
  children: ReactNode;
  submitLabel: string;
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
        <p className="mt-2 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {state.error}
        </p>
      )}
      <div className="mt-4">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
