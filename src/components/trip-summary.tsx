"use client";

import { useState, useTransition } from "react";
import { summarizeTripSpend } from "@/lib/actions/summaries";
import { btnSecondary } from "@/components/ui";

// Sonnet report summary (ARCHITECTURE.md §11). On-demand; budget-gated server-side.
export function TripSummary({ tripId }: { tripId: string }) {
  const [pending, startTransition] = useTransition();
  const [summary, setSummary] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        className={btnSecondary}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result = await summarizeTripSpend(tripId);
            if (!result.ok) {
              setMessage(result.error);
            } else if (result.data.budgetExhausted) {
              setMessage("AI budget exhausted — summary unavailable.");
            } else {
              setSummary(result.data.summary ?? "No summary produced.");
            }
          });
        }}
      >
        {pending ? "Summarizing…" : "Summarize spend (AI)"}
      </button>
      {message && <p className="mt-2 text-sm text-amber-700">{message}</p>}
      {summary && (
        <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          {summary}
        </p>
      )}
    </div>
  );
}
