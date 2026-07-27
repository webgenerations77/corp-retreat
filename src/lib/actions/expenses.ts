"use server";

import { revalidatePath } from "next/cache";
import { ExpenseCategory, ExpenseStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import {
  runAction,
  requireString,
  optionalString,
  type ActionResult,
} from "@/lib/actions/helpers";
import { dollarsToCents } from "@/lib/money";
import { uploadReceiptImage } from "@/lib/blob";
import { runReceiptOcr, type OcrResult, AiBudgetExceededError } from "@/lib/ai/client";
import { evaluatePolicy, mileageAmountCents, perDiemAmountCents } from "@/lib/policy";

function parseCategory(value: FormDataEntryValue | null): ExpenseCategory {
  const v = String(value ?? "");
  if (v in ExpenseCategory) return v as ExpenseCategory;
  throw new Error(`Invalid category: ${v}`);
}

function parseDate(value: FormDataEntryValue | null, field: string): Date {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) throw new Error(`${field} is not a valid date`);
  return d;
}

async function loadPolicyThresholds(orgId: string) {
  const policy = await prisma.expensePolicy.findUnique({ where: { orgId } });
  return {
    receiptRequiredOverCents: policy?.receiptRequiredOverCents ?? 2500,
    perDiemRateCents: policy?.perDiemRateCents ?? 7500,
    maxNightlyLodgingCents: policy?.maxNightlyLodgingCents ?? 30000,
    mileageRateCentsPerMile: policy?.mileageRateCentsPerMile ?? 67,
  };
}

export type ReceiptOcrResult = {
  receiptId: string;
  ocr: OcrResult | null;
  budgetExhausted: boolean;
};

/**
 * Capture flow (§7): upload the receipt image to Blob, create a Receipt row,
 * then run budget-gated Haiku OCR. Returns the receiptId + the OCR suggestion
 * (never auto-committed). Degrades gracefully: if the budget is exhausted or
 * OCR fails, the receipt still exists and the form falls back to manual entry.
 * Gate: authorize(submit_expense).
 */
export async function createReceiptAndOcr(
  tripId: string,
  formData: FormData,
): Promise<ActionResult<ReceiptOcrResult>> {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "submit_expense");

    const file = formData.get("receipt");
    if (!(file instanceof File) || file.size === 0) {
      throw new Error("No receipt image provided");
    }

    const { url, contentType } = await uploadReceiptImage(file);
    const receipt = await prisma.receipt.create({
      data: { blobUrl: url, contentType },
      select: { id: true },
    });

    // OCR is best-effort. Budget exhaustion and failures both degrade to manual.
    let ocr: OcrResult | null = null;
    let budgetExhausted = false;
    try {
      const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      const res = await runReceiptOcr(orgId, receipt.id, { base64, contentType });
      ocr = res.result;
    } catch (err) {
      if (err instanceof AiBudgetExceededError) {
        budgetExhausted = true;
      } else {
        throw err;
      }
    }

    return { receiptId: receipt.id, ocr, budgetExhausted };
  });
}

/**
 * Create or update a DRAFT expense (§7). Gate: authorize(submit_expense) +
 * ownership on update. Handles special categories: MILEAGE (amount computed
 * from policy rate × miles) and PER_DIEM (amount = policy per-diem rate).
 */
export async function saveExpense(tripId: string, formData: FormData) {
  return runAction(async () => {
    const userId = await requireUserId();
    const { orgId } = await authorize(userId, tripId, "submit_expense");

    const expenseId = optionalString(formData.get("expenseId"));
    const category = parseCategory(formData.get("category"));
    const policy = await loadPolicyThresholds(orgId);

    // Compute amount, honoring special categories.
    let amountCents: number;
    let mileage: number | null = null;
    let perDiemDay: Date | null = null;

    if (category === ExpenseCategory.MILEAGE) {
      const miles = Number.parseFloat(String(formData.get("mileage") ?? ""));
      if (!Number.isFinite(miles) || miles < 0) throw new Error("Mileage must be a non-negative number");
      mileage = miles;
      amountCents = mileageAmountCents(miles, policy);
    } else if (category === ExpenseCategory.PER_DIEM) {
      perDiemDay = parseDate(formData.get("perDiemDay"), "Per-diem day");
      amountCents = perDiemAmountCents(policy);
    } else {
      const amountRaw = requireString(formData.get("amount"), "Amount");
      amountCents = dollarsToCents(amountRaw);
      if (amountCents <= 0) throw new Error("Amount must be greater than zero");
    }

    const receiptId = optionalString(formData.get("receiptId"));
    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { costCenterId: true },
    });

    const data = {
      category,
      vendor: requireString(formData.get("vendor"), "Vendor"),
      amountCents,
      currency: (optionalString(formData.get("currency")) ?? "USD").toUpperCase(),
      spentAt: parseDate(formData.get("spentAt"), "Date"),
      description: optionalString(formData.get("description")),
      mileage,
      perDiemDay,
    };

    if (expenseId) {
      // Only DRAFT/REJECTED are editable (§7); EXPORTED is terminal.
      const existing = await prisma.expense.findUniqueOrThrow({
        where: { id: expenseId },
        select: { userId: true, tripId: true, status: true },
      });
      if (existing.tripId !== tripId) throw new Error("Expense not on this trip");
      if (existing.userId !== userId) throw new Error("Not your expense");
      if (
        existing.status !== ExpenseStatus.DRAFT &&
        existing.status !== ExpenseStatus.REJECTED
      ) {
        throw new Error("Only draft or rejected expenses can be edited");
      }
      await prisma.expense.update({
        where: { id: expenseId },
        data: { ...data, receiptId: receiptId || null },
      });
      revalidatePath(`/expenses/${expenseId}`);
      revalidatePath(`/orgs/${orgId}/trips/${tripId}/expenses`);
      return expenseId;
    }

    const created = await prisma.expense.create({
      data: {
        ...data,
        tripId,
        userId,
        costCenterId: trip.costCenterId,
        receiptId: receiptId || null,
        status: ExpenseStatus.DRAFT,
      },
      select: { id: true },
    });
    revalidatePath(`/orgs/${orgId}/trips/${tripId}/expenses`);
    return created.id;
  });
}

/**
 * Submit a DRAFT/REJECTED expense (§7). Runs policy evaluation (flags never
 * block), transitions to SUBMITTED. Gate: authorize(submit_expense) + ownership.
 */
export async function submitExpense(expenseId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const expense = await prisma.expense.findUniqueOrThrow({
      where: { id: expenseId },
      select: {
        tripId: true,
        userId: true,
        status: true,
        category: true,
        amountCents: true,
        receiptId: true,
        trip: { select: { orgId: true } },
      },
    });
    await authorize(userId, expense.tripId, "submit_expense");
    if (expense.userId !== userId) throw new Error("Not your expense");
    if (
      expense.status !== ExpenseStatus.DRAFT &&
      expense.status !== ExpenseStatus.REJECTED
    ) {
      throw new Error("Only draft or rejected expenses can be submitted");
    }

    const policy = await loadPolicyThresholds(expense.trip.orgId);
    const policyFlags = evaluatePolicy(
      {
        category: expense.category,
        amountCents: expense.amountCents,
        hasReceipt: expense.receiptId != null,
      },
      policy,
    );

    // Policy never blocks — flags are informational for the approver (§7).
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: ExpenseStatus.SUBMITTED,
        policyFlags,
        // Clear any prior rejection state on resubmit.
        rejectionNote: null,
        approverId: null,
        approvedAt: null,
      },
    });

    revalidatePath(`/expenses/${expenseId}`);
    revalidatePath(`/orgs/${expense.trip.orgId}/approvals`);
  });
}

/** Delete a DRAFT/REJECTED expense. Gate: authorize(submit_expense) + ownership. */
export async function deleteExpense(expenseId: string) {
  return runAction(async () => {
    const userId = await requireUserId();
    const expense = await prisma.expense.findUniqueOrThrow({
      where: { id: expenseId },
      select: { tripId: true, userId: true, status: true, trip: { select: { orgId: true } } },
    });
    await authorize(userId, expense.tripId, "submit_expense");
    if (expense.userId !== userId) throw new Error("Not your expense");
    if (
      expense.status !== ExpenseStatus.DRAFT &&
      expense.status !== ExpenseStatus.REJECTED
    ) {
      throw new Error("Only draft or rejected expenses can be deleted");
    }
    await prisma.expense.delete({ where: { id: expenseId } });
    revalidatePath(`/orgs/${expense.trip.orgId}/trips/${expense.tripId}/expenses`);
  });
}
