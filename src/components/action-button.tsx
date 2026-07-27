"use client";

import { useState, useTransition, type ReactNode } from "react";

type Result = { ok: true; data: unknown } | { ok: false; error: string };

/**
 * A button that invokes a (bound) server action returning an ActionResult, with
 * optional confirmation and inline error display. For no-form actions like
 * approve / reject / delete / dismiss.
 */
export function ActionButton({
  action,
  children,
  className,
  confirm,
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  className: string;
  confirm?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          startTransition(async () => {
            const result = await action();
            if (!result.ok) setError(result.error);
          });
        }}
      >
        {pending ? "Working…" : children}
      </button>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </span>
  );
}
