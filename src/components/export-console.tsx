"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runExport } from "@/lib/actions/exports";
import { formatCents } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { Card, inputClass, btnPrimary, StatusBadge } from "@/components/ui";

type Row = {
  id: string;
  vendor: string;
  category: string;
  amountCents: number;
  currency: string;
  spentAt: string;
  tripName: string;
  submitter: string;
  flags: number;
};

const FORMATS = ["CSV", "CONCUR", "EXPENSIFY", "QUICKBOOKS"] as const;

export function ExportConsole({ orgId, rows }: { orgId: string; rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [format, setFormat] = useState<(typeof FORMATS)[number]>("CSV");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ url: string; count: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allSelected = rows.length > 0 && selected.size === rows.length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function run() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await runExport(orgId, format, [...selected]);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage({ url: result.data.blobUrl, count: result.data.count });
      setSelected(new Set());
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          className={`${inputClass} w-auto`}
          value={format}
          onChange={(e) => setFormat(e.target.value as (typeof FORMATS)[number])}
        >
          {FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || selected.size === 0}
          onClick={run}
          className={btnPrimary}
        >
          {pending ? "Exporting…" : `Export ${selected.size || ""} selected`}
        </button>
        {message && (
          <a href={message.url} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
            Download file ({message.count} expenses) →
          </a>
        )}
        {error && <span className="text-sm text-rose-600">{error}</span>}
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
                    }
                  />
                </th>
                <th className="px-4 py-3">Submitter</th>
                <th className="px-4 py-3">Trip</th>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No approved expenses awaiting export.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className={selected.has(r.id) ? "bg-indigo-50/50" : "hover:bg-slate-50"}>
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                    </td>
                    <td className="px-4 py-3 text-slate-700">{r.submitter}</td>
                    <td className="px-4 py-3 text-slate-600">{r.tripName}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.vendor}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(r.spentAt)}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">
                      {formatCents(r.amountCents, r.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status="APPROVED" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
