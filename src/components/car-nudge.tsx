import Link from "next/link";
import { dismissCarNudge } from "@/lib/actions/rentals";
import { ActionButton } from "@/components/action-button";
import { btnPrimary } from "@/components/ui";

// Dismissible "Add a rental car?" nudge (ARCHITECTURE.md §9). A hint, never a blocker.
export function CarNudge({ tripId, travelHref }: { tripId: string; travelHref: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div>
        <p className="font-medium text-amber-900">Add a rental car?</p>
        <p className="text-sm text-amber-700">
          This trip has an inbound flight and a venue that looks far from the airport, but no
          ground transport recorded.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Link href={travelHref} className={btnPrimary}>
          Add a car
        </Link>
        <ActionButton
          action={dismissCarNudge.bind(null, tripId)}
          className="text-sm font-medium text-amber-700 hover:text-amber-900"
        >
          Dismiss
        </ActionButton>
      </div>
    </div>
  );
}
