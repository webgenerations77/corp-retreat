import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { authorize, AuthzError } from "@/lib/authz";
import { PageHeader } from "@/components/ui";
import { ExpenseCapture } from "@/components/expense-capture";

// Capture flow (ARCHITECTURE.md §7, §13). Gate: submit_expense.
export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ orgId: string; tripId: string }>;
}) {
  const { orgId, tripId } = await params;
  const userId = await requireUserId();

  try {
    await authorize(userId, tripId, "submit_expense");
  } catch (err) {
    if (err instanceof AuthzError) redirect(`/orgs/${orgId}`);
    throw err;
  }

  const trip = await prisma.trip.findUniqueOrThrow({
    where: { id: tripId },
    select: { name: true },
  });

  return (
    <div>
      <PageHeader title="Add expense" subtitle={`${trip.name} · snap a receipt or enter manually.`} />
      <ExpenseCapture tripId={tripId} />
    </div>
  );
}
