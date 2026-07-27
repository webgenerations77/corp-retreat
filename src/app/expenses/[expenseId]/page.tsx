import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorize, authorizeOrg, AuthzError } from "@/lib/authz";
import { submitExpense, deleteExpense } from "@/lib/actions/expenses";
import { approveExpense, rejectExpense } from "@/lib/actions/approvals";
import { TopBar } from "@/components/top-bar";
import { ActionButton } from "@/components/action-button";
import { ActionForm } from "@/components/action-form";
import { ExpenseCapture } from "@/components/expense-capture";
import {
  Card,
  CardBody,
  PageHeader,
  StatusBadge,
  Badge,
  Field,
  inputClass,
  btnPrimary,
  btnDanger,
} from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatCents, centsToDollars } from "@/lib/money";

export default async function ExpenseDetailPage({
  params,
}: {
  params: Promise<{ expenseId: string }>;
}) {
  const { expenseId } = await params;
  const userId = await requireUserId();
  const session = await auth();

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    include: {
      trip: { select: { id: true, orgId: true, name: true } },
      user: true,
      receipt: true,
      costCenter: true,
      exportBatch: true,
    },
  });
  if (!expense) redirect("/dashboard");

  // Visibility: same rule as authorize view_trip (§13).
  try {
    await authorize(userId, expense.trip.id, "view_trip");
  } catch (err) {
    if (err instanceof AuthzError) redirect("/dashboard");
    throw err;
  }

  const isOwner = expense.userId === userId;
  const isEditable = expense.status === "DRAFT" || expense.status === "REJECTED";

  // Can this actor act on approvals? (Exact routing eligibility is enforced in
  // the action; here we only decide whether to show the controls.)
  let canApprove = false;
  if (expense.status === "SUBMITTED") {
    try {
      await authorizeOrg(userId, expense.trip.orgId, "approve_expenses");
      canApprove = true;
    } catch {
      canApprove = false;
    }
  }

  // Resolve approver name if stamped.
  const approver = expense.approverId
    ? await prisma.orgMember.findUnique({
        where: { id: expense.approverId },
        include: { user: true },
      })
    : null;

  return (
    <div>
      <TopBar email={session?.user?.email} />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title={expense.vendor}
          subtitle={
            <span>
              <Link href={`/orgs/${expense.trip.orgId}/trips/${expense.trip.id}`} className="text-indigo-600 hover:text-indigo-500">
                {expense.trip.name}
              </Link>{" "}
              · {expense.category}
            </span>
          }
          action={<StatusBadge status={expense.status} />}
        />

        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardBody>
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <Detail label="Amount" value={formatCents(expense.amountCents, expense.currency)} />
                  <Detail label="Date" value={formatDate(expense.spentAt)} />
                  <Detail label="Submitter" value={expense.user.name ?? expense.user.email ?? "—"} />
                  <Detail label="Cost center" value={expense.costCenter ? `${expense.costCenter.name} (${expense.costCenter.code})` : "—"} />
                  {expense.mileage != null && <Detail label="Miles" value={String(expense.mileage)} />}
                  {expense.perDiemDay && <Detail label="Per-diem day" value={formatDate(expense.perDiemDay)} />}
                  {expense.description && <Detail label="Description" value={expense.description} />}
                </dl>

                {expense.policyFlags.length > 0 && (
                  <div className="mt-5">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                      Policy flags
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {expense.policyFlags.map((f) => (
                        <Badge key={f} tone="amber">
                          {f.replace(/_/g, " ")}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>

            {expense.receipt && (
              <Card>
                <CardBody>
                  <h2 className="mb-3 font-semibold text-slate-900">Receipt</h2>
                  {expense.receipt.contentType.startsWith("image/") ? (
                    <Image
                      src={expense.receipt.blobUrl}
                      alt="Receipt"
                      width={800}
                      height={1000}
                      unoptimized
                      className="max-h-[500px] w-auto rounded-lg border border-slate-200"
                    />
                  ) : (
                    <a href={expense.receipt.blobUrl} className="text-indigo-600 hover:text-indigo-500">
                      Download receipt
                    </a>
                  )}
                </CardBody>
              </Card>
            )}

            {isOwner && isEditable && (
              <Card>
                <CardBody>
                  <h2 className="mb-4 font-semibold text-slate-900">Edit draft</h2>
                  <ExpenseCapture
                    tripId={expense.trip.id}
                    expenseId={expense.id}
                    initial={{
                      category: expense.category,
                      vendor: expense.vendor,
                      amount: centsToDollars(expense.amountCents),
                      currency: expense.currency,
                      spentAt: expense.spentAt.toISOString().slice(0, 10),
                      description: expense.description ?? "",
                      mileage: expense.mileage != null ? String(expense.mileage) : "",
                      perDiemDay: expense.perDiemDay
                        ? expense.perDiemDay.toISOString().slice(0, 10)
                        : new Date().toISOString().slice(0, 10),
                      receiptId: expense.receiptId,
                    }}
                  />
                </CardBody>
              </Card>
            )}
          </div>

          <aside className="space-y-6">
            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-slate-900">Status timeline</h2>
                <ol className="space-y-3 text-sm">
                  <TimelineItem label="Created" value={formatDateTime(expense.createdAt)} />
                  <TimelineItem label="Current status" value={expense.status} />
                  {expense.approvedAt && (
                    <TimelineItem
                      label={expense.status === "REJECTED" ? "Rejected" : "Approved"}
                      value={`${formatDateTime(expense.approvedAt)}${approver ? ` · ${approver.user.name ?? approver.user.email}` : ""}`}
                    />
                  )}
                  {expense.rejectionNote && (
                    <li className="rounded-md bg-rose-50 px-3 py-2 text-rose-700">
                      “{expense.rejectionNote}”
                    </li>
                  )}
                  {expense.exportBatch && (
                    <TimelineItem
                      label="Exported"
                      value={`${expense.exportBatch.format} · ${formatDate(expense.exportBatch.createdAt)}`}
                    />
                  )}
                </ol>
              </CardBody>
            </Card>

            {/* Owner actions */}
            {isOwner && isEditable && (
              <Card>
                <CardBody className="space-y-3">
                  <h2 className="font-semibold text-slate-900">Actions</h2>
                  <ActionButton action={submitExpense.bind(null, expense.id)} className={btnPrimary}>
                    Submit for approval
                  </ActionButton>
                  <ActionButton
                    action={deleteExpense.bind(null, expense.id)}
                    className={btnDanger}
                    confirm="Delete this expense?"
                  >
                    Delete
                  </ActionButton>
                </CardBody>
              </Card>
            )}

            {/* Approver actions */}
            {canApprove && (
              <Card>
                <CardBody className="space-y-4">
                  <h2 className="font-semibold text-slate-900">Approve or reject</h2>
                  <ActionButton action={approveExpense.bind(null, expense.id)} className={btnPrimary}>
                    Approve
                  </ActionButton>
                  <div className="border-t border-slate-100 pt-4">
                    <ActionForm action={rejectExpense.bind(null, expense.id)} submitLabel="Reject">
                      <Field label="Rejection note">
                        <textarea name="rejectionNote" rows={2} className={inputClass} placeholder="Reason (optional)" />
                      </Field>
                    </ActionForm>
                  </div>
                </CardBody>
              </Card>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{value}</dd>
    </div>
  );
}

function TimelineItem({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-start justify-between gap-3">
      <span className="text-slate-400">{label}</span>
      <span className="text-right font-medium text-slate-700">{value}</span>
    </li>
  );
}
