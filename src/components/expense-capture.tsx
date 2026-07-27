"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createReceiptAndOcr, saveExpense } from "@/lib/actions/expenses";
import {
  Card,
  CardBody,
  Field,
  inputClass,
  btnPrimary,
  btnSecondary,
} from "@/components/ui";

const CATEGORIES = [
  "AIRFARE",
  "LODGING",
  "MEALS",
  "GROUND_TRANSPORT",
  "RENTAL_CAR",
  "FUEL",
  "REGISTRATION",
  "MILEAGE",
  "PER_DIEM",
  "ENTERTAINMENT",
  "SUPPLIES",
  "OTHER",
] as const;

type Fields = {
  category: string;
  vendor: string;
  amount: string;
  currency: string;
  spentAt: string;
  description: string;
  mileage: string;
  perDiemDay: string;
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Expense capture flow (ARCHITECTURE.md §7). Receipt upload → Haiku OCR →
 * EDITABLE pre-fill (never auto-committed). Manual entry always works; OCR
 * failure or budget exhaustion degrades gracefully to a blank form.
 */
export function ExpenseCapture({
  tripId,
  expenseId,
  initial,
}: {
  tripId: string;
  expenseId?: string;
  initial?: Partial<Fields> & { receiptId?: string | null };
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(initial?.receiptId ?? null);
  const [ocrNote, setOcrNote] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [ocrRunning, startOcr] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({
    category: initial?.category ?? "MEALS",
    vendor: initial?.vendor ?? "",
    amount: initial?.amount ?? "",
    currency: initial?.currency ?? "USD",
    spentAt: initial?.spentAt ?? today(),
    description: initial?.description ?? "",
    mileage: initial?.mileage ?? "",
    perDiemDay: initial?.perDiemDay ?? today(),
  });

  const set = (k: keyof Fields, v: string) => setFields((f) => ({ ...f, [k]: v }));

  function runOcr() {
    if (!file) return;
    setError(null);
    setOcrNote(null);
    startOcr(async () => {
      const fd = new FormData();
      fd.set("receipt", file);
      const result = await createReceiptAndOcr(tripId, fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReceiptId(result.data.receiptId);
      if (result.data.budgetExhausted) {
        setOcrNote("AI budget exhausted — receipt saved, please fill the form manually.");
        return;
      }
      const ocr = result.data.ocr;
      if (!ocr) {
        setOcrNote("Couldn't read the receipt — receipt saved, please fill the form manually.");
        return;
      }
      setFields((f) => ({
        ...f,
        vendor: ocr.vendor ?? f.vendor,
        amount: ocr.amount != null ? String(ocr.amount) : f.amount,
        currency: ocr.currency ?? f.currency,
        spentAt: ocr.date ? ocr.date.slice(0, 10) : f.spentAt,
        category:
          ocr.category && CATEGORIES.includes(ocr.category as (typeof CATEGORIES)[number])
            ? ocr.category
            : f.category,
      }));
      setOcrNote("Extracted from receipt — review and edit before saving.");
    });
  }

  function save() {
    setError(null);
    startSaving(async () => {
      const fd = new FormData();
      if (expenseId) fd.set("expenseId", expenseId);
      fd.set("category", fields.category);
      fd.set("vendor", fields.vendor);
      fd.set("currency", fields.currency);
      fd.set("spentAt", fields.spentAt);
      fd.set("description", fields.description);
      if (receiptId) fd.set("receiptId", receiptId);
      if (fields.category === "MILEAGE") {
        fd.set("mileage", fields.mileage);
      } else if (fields.category === "PER_DIEM") {
        fd.set("perDiemDay", fields.perDiemDay);
      } else {
        fd.set("amount", fields.amount);
      }
      const result = await saveExpense(tripId, fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/expenses/${result.data}`);
      router.refresh();
    });
  }

  const saveLabel = expenseId ? "Save changes" : "Save draft";

  const isMileage = fields.category === "MILEAGE";
  const isPerDiem = fields.category === "PER_DIEM";

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-1">
        <CardBody>
          <h3 className="mb-2 font-semibold text-slate-900">1. Receipt (optional)</h3>
          <p className="mb-3 text-sm text-slate-500">
            Snap a photo — AI pre-fills the form. You can also skip this and enter details manually.
          </p>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-indigo-700"
          />
          <button
            type="button"
            disabled={!file || ocrRunning}
            onClick={runOcr}
            className={`${btnSecondary} mt-3`}
          >
            {ocrRunning ? "Reading receipt…" : "Extract with AI"}
          </button>
          {receiptId && !ocrRunning && (
            <p className="mt-2 text-xs text-emerald-700">Receipt attached.</p>
          )}
          {ocrNote && <p className="mt-2 text-xs text-slate-500">{ocrNote}</p>}
        </CardBody>
      </Card>

      <Card className="lg:col-span-2">
        <CardBody>
          <h3 className="mb-4 font-semibold text-slate-900">2. Expense details</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category">
              <select
                className={inputClass}
                value={fields.category}
                onChange={(e) => set("category", e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ")}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vendor">
              <input className={inputClass} value={fields.vendor} onChange={(e) => set("vendor", e.target.value)} />
            </Field>

            {isMileage ? (
              <Field label="Miles" hint="Amount is computed from the org mileage rate.">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  className={inputClass}
                  value={fields.mileage}
                  onChange={(e) => set("mileage", e.target.value)}
                />
              </Field>
            ) : isPerDiem ? (
              <Field label="Per-diem day" hint="Amount is the org per-diem rate.">
                <input
                  type="date"
                  className={inputClass}
                  value={fields.perDiemDay}
                  onChange={(e) => set("perDiemDay", e.target.value)}
                />
              </Field>
            ) : (
              <Field label="Amount">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className={inputClass}
                  value={fields.amount}
                  onChange={(e) => set("amount", e.target.value)}
                />
              </Field>
            )}

            <Field label="Currency">
              <input
                className={inputClass}
                maxLength={3}
                value={fields.currency}
                onChange={(e) => set("currency", e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Date">
              <input
                type="date"
                className={inputClass}
                value={fields.spentAt}
                onChange={(e) => set("spentAt", e.target.value)}
              />
            </Field>
            <div className="col-span-2">
              <Field label="Description">
                <input className={inputClass} value={fields.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
            </div>
          </div>

          {error && (
            <p className="mt-4 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
          )}

          <div className="mt-5 flex gap-2">
            <button type="button" disabled={saving} onClick={save} className={btnPrimary}>
              {saving ? "Saving…" : saveLabel}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Submit it for approval from the expense detail page.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
