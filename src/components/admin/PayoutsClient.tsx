"use client";

import * as React from "react";
import { PhoneCall, Download, CheckCircle2, XCircle, Banknote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { AgentPayout } from "@/types/domain";
import { downloadCsv, formatBDT, formatDhakaDate } from "@/lib/utils";

export function PayoutsClient({ initialPayouts }: { initialPayouts: AgentPayout[] }) {
  const [payouts, setPayouts] = React.useState(initialPayouts);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);

  const readyToPay = payouts.filter(
    (p) => p.status === "pending" && p.phone_audit_status !== "pending"
  );
  const totalReady = readyToPay.reduce((s, p) => s + p.amount_bdt, 0);
  const pendingAuditCalls = payouts.filter((p) => p.phone_audit_status === "pending");

  async function recordPhoneAudit(payoutId: string, result: "passed" | "failed") {
    setBusy(payoutId);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "phone_audit", payoutId, result }),
    });
    const json = (await res.json()) as { ok?: boolean; payout?: AgentPayout };
    if (res.ok && json.ok && json.payout) {
      setPayouts((prev) => prev.map((p) => (p.id === payoutId ? json.payout! : p)));
      setToast(`30-second phone audit marked as ${result.toUpperCase()}.`);
    }
    setBusy(null);
  }

  async function releaseBatch() {
    if (readyToPay.length === 0) return;
    setBusy("batch");
    const ids = readyToPay.map((p) => p.id);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "batch_pay", payoutIds: ids }),
    });
    const json = (await res.json()) as { ok?: boolean; paidCount?: number };
    if (res.ok && json.ok) {
      const now = new Date().toISOString();
      setPayouts((prev) =>
        prev.map((p) => (ids.includes(p.id) ? { ...p, status: "paid", paid_at: now } : p))
      );
      setToast(`Released batch payout for ${json.paidCount ?? ids.length} approved visits.`);
    }
    setBusy(null);
  }

  function handleExportCsv() {
    downloadCsv(
      `utpadonindex-payouts-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Agent Code", "Agent Name", "Factory Code", "Factory Name", "Amount (BDT)", "Phone Audit", "Status"],
      payouts.map((p) => [
        p.agent_code,
        p.agent_name,
        p.factory_code,
        p.factory_name,
        p.amount_bdt,
        p.phone_audit_status,
        p.status,
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Agent Payouts & 10% Phone Audit</h1>
          <p className="text-sm text-slate-600">
            Verify 1 in 10 approved factories via a 30-second call before releasing bKash/bank batches.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" />
            Export bKash CSV
          </Button>
          <Button size="sm" onClick={releaseBatch} disabled={busy !== null || readyToPay.length === 0}>
            <Banknote className="h-4 w-4" />
            Release Batch ({formatBDT(totalReady)})
          </Button>
        </div>
      </div>

      {toast && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {toast}
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-semibold text-slate-500">Ready for Release</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-800">{formatBDT(totalReady)}</div>
            <div className="text-xs text-slate-500">{readyToPay.length} visit(s) cleared</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-semibold text-slate-500">Pending 10% Phone Calls</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700">{pendingAuditCalls.length}</div>
            <div className="text-xs text-slate-500">Must pass before payout release</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs font-semibold text-slate-500">Total Paid Out</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {formatBDT(
                payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount_bdt, 0)
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <div tabIndex={0} role="region" aria-labelledby="payout-table-caption" className="uix-table-region">
          <table className="uix-table-stack text-left text-sm">
            <caption id="payout-table-caption" className="visually-hidden">
              Agent payout batch and random phone audit checklist
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Agent / Factory</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Amount</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">10% Phone Audit</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Payout Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {payouts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <th className="px-4 py-3 font-semibold text-slate-900">
                    <div className="font-mono text-xs text-emerald-800">
                      {p.agent_code} • {p.factory_code}
                    </div>
                    <div>{p.factory_name}</div>
                  </th>
                  <td data-label="Amount" className="px-4 py-3 font-bold tabular-nums">
                    {formatBDT(p.amount_bdt)}
                  </td>
                  <td data-label="Phone Audit" className="px-4 py-3">
                    {p.phone_audit_required ? (
                      <Badge
                        tone={
                          p.phone_audit_status === "passed"
                            ? "emerald"
                            : p.phone_audit_status === "failed"
                            ? "rose"
                            : "amber"
                        }
                      >
                        <PhoneCall className="h-3 w-3" />
                        {p.phone_audit_status}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">Not sampled</span>
                    )}
                  </td>
                  <td data-label="Status" className="px-4 py-3">
                    <Badge
                      tone={p.status === "paid" ? "emerald" : p.status === "held" ? "rose" : "amber"}
                    >
                      {p.status}
                    </Badge>
                    {p.paid_at && (
                      <span className="block text-[10px] text-slate-500 mt-0.5">
                        {formatDhakaDate(p.paid_at)}
                      </span>
                    )}
                  </td>
                  <td data-label="Action" className="px-4 py-3">
                    {p.phone_audit_status === "pending" ? (
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          onClick={() => recordPhoneAudit(p.id, "passed")}
                          disabled={busy !== null}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pass
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => recordPhoneAudit(p.id, "failed")}
                          disabled={busy !== null}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Hold
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
