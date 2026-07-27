"use server";

import { revalidatePath } from "next/cache";
import { ExpenseStatus, OrgRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, optionalString } from "@/lib/actions/helpers";
import { isEligibleApprover } from "@/lib/approvals";

/**
 * Loads an expense, checks the actor can approve_expenses AND is a routing-
 * eligible approver (§5, §7, §16.7), and returns the approver's OrgMember id.
 * Throws otherwise. Shared by approve/reject.
 */
async function assertCanAction(actorUserId: string, expenseId: string) {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    select: {
      id: true,
      status: true,
      userId: true, // submitter (User id)
      trip: { select: { orgId: true } },
    },
  });
  const orgId = expense.trip.orgId;

  // Org-tier permission gate.
  const approver = await authorizeOrg(actorUserId, orgId, "approve_expenses");

  // Submitter's org membership drives routing.
  const submitter = await prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId, userId: expense.userId } },
    select: { id: true, reportsToId: true, costCenterId: true },
  });
  if (!submitter) throw new Error("Submitter is not a member of this org");

  // Is there any MANAGER/FINANCE (other than the submitter) in the cost center?
  let costCenterHasEligibleManager = false;
  if (submitter.costCenterId) {
    const count = await prisma.orgMember.count({
      where: {
        orgId,
        costCenterId: submitter.costCenterId,
        role: { in: [OrgRole.MANAGER, OrgRole.FINANCE] },
        id: { not: submitter.id },
      },
    });
    costCenterHasEligibleManager = count > 0;
  }

  const eligible = isEligibleApprover({
    approverMemberId: approver.memberId,
    approverRole: approver.role,
    approverCostCenterId: approver.costCenterId,
    submitterReportsToId: submitter.reportsToId,
    submitterCostCenterId: submitter.costCenterId,
    costCenterHasEligibleManager,
  });
  if (!eligible) {
    throw new Error("You are not the routing-eligible approver for this expense");
  }

  return { orgId, approverMemberId: approver.memberId, status: expense.status };
}

/** Approve a SUBMITTED expense. Gate: approve_expenses + routing eligibility. */
export async function approveExpense(expenseId: string) {
  return runAction(async () => {
    const actor = await requireUserId();
    const { orgId, approverMemberId, status } = await assertCanAction(actor, expenseId);
    if (status !== ExpenseStatus.SUBMITTED) {
      throw new Error("Only submitted expenses can be approved");
    }
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: ExpenseStatus.APPROVED,
        approverId: approverMemberId,
        approvedAt: new Date(),
        rejectionNote: null,
      },
    });
    revalidatePath(`/orgs/${orgId}/approvals`);
    revalidatePath(`/expenses/${expenseId}`);
  });
}

/** Reject a SUBMITTED expense with a note. Gate: approve_expenses + eligibility. */
export async function rejectExpense(expenseId: string, formData: FormData) {
  return runAction(async () => {
    const actor = await requireUserId();
    const { orgId, approverMemberId, status } = await assertCanAction(actor, expenseId);
    if (status !== ExpenseStatus.SUBMITTED) {
      throw new Error("Only submitted expenses can be rejected");
    }
    const note = optionalString(formData.get("rejectionNote"));
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: ExpenseStatus.REJECTED,
        approverId: approverMemberId,
        approvedAt: new Date(),
        rejectionNote: note,
      },
    });
    revalidatePath(`/orgs/${orgId}/approvals`);
    revalidatePath(`/expenses/${expenseId}`);
  });
}
