"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, type ActionResult } from "@/lib/actions/helpers";
import { generateReportSummary, AiBudgetExceededError } from "@/lib/ai/client";
import { formatCents } from "@/lib/money";

/**
 * Generate a Sonnet prose summary of a trip's spend for approvers/finance (§11).
 * Budget-gated (inside generateReportSummary). Gate: authorize(view_trip).
 */
export async function summarizeTripSpend(
  tripId: string,
): Promise<ActionResult<{ summary: string | null; budgetExhausted: boolean }>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "view_trip");

    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: {
        name: true,
        destination: true,
        expenses: {
          select: {
            category: true,
            vendor: true,
            amountCents: true,
            currency: true,
            status: true,
            policyFlags: true,
          },
        },
      },
    });

    if (trip.expenses.length === 0) {
      return { summary: "No expenses recorded for this trip yet.", budgetExhausted: false };
    }

    const lines = trip.expenses
      .map(
        (e) =>
          `- ${e.category} at ${e.vendor}: ${formatCents(e.amountCents, e.currency)} ` +
          `[${e.status}${e.policyFlags.length ? `, flags: ${e.policyFlags.join(", ")}` : ""}]`,
      )
      .join("\n");
    const prompt =
      `Trip "${trip.name}" to ${trip.destination}. Expenses:\n${lines}\n\n` +
      `Summarize total spend, notable items, and any policy concerns in 3-4 sentences.`;

    try {
      const { summary } = await generateReportSummary(orgId, prompt, tripId);
      revalidatePath(`/orgs/${orgId}/trips/${tripId}`);
      return { summary, budgetExhausted: false };
    } catch (err) {
      if (err instanceof AiBudgetExceededError) {
        return { summary: null, budgetExhausted: true };
      }
      throw err;
    }
  });
}
