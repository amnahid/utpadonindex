"use client";

import * as React from "react";
import {
  PhoneCall,
  Download,
  CheckCircle2,
  XCircle,
  Banknote,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { hasPermission } from "@/lib/rbac";
import type { AgentPayout, SessionAuthz } from "@/types/domain";
import { downloadCsv, formatBDT, formatDhakaDate } from "@/lib/utils";

export function PayoutsClient({
  initialPayouts,
  authz,
}: {
  initialPayouts: AgentPayout[];
  authz: SessionAuthz;
}) {
  const [payouts, setPayouts] = React.useState(initialPayouts);
  const [statusFilter, setStatusFilter] = React.useState<"all" | "pending" | "held" | "paid">("all");
  const [agentFilter, setAgentFilter] = React.useState("all");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Phone audit notes modal
  const [auditModal, setAuditModal] = React.useState<{
    payout: AgentPayout;
    result: "passed" | "failed";
  } | null>(null);
  const [auditNotes, setAuditNotes] = React.useState("");

  // Amount adjustment modal
  const [adjustModal, setAdjustModal] = React.useState<AgentPayout | null>(null);
  const [adjustAmount, setAdjustAmount] = React.useState(250);
  const [adjustNotes, setAdjustNotes] = React.useState("");

  const canAuditPhone = hasPermission(authz, "payouts.audit_phone");
  const canRelease = hasPermission(authz, "payouts.release");

  const distinctAgents = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of payouts) {
      if (p.agent_id && !map.has(p.agent_id)) {
        map.set(p.agent_id, `${p.agent_code || "AGENT"} — ${p.agent_name || "Field Agent"}`);
      }
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [payouts]);

  const visible = React.useMemo(() => {
    return payouts.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (agentFilter !== "all" && p.agent_id !== agentFilter) return false;
      return true;
    });
  }, [payouts, statusFilter, agentFilter]);

  const readyToPay = payouts.filter(
    (p) => p.status === "pending" && p.phone_audit_status !== "pending"
  );
  const totalReady = readyToPay.reduce((s, p) => s + p.amount_bdt, 0);
  const pendingAuditCalls = payouts.filter((p) => p.phone_audit_status === "pending");

  function openAuditModal(payout: AgentPayout, result: "passed" | "failed") {
    setAuditModal({ payout, result });
    setAuditNotes(
      result === "passed"
        ? "30s verification call confirmed factory signboard and manager details."
        : "Call mismatch or unreachable — holding payout for supervisor review."
    );
  }

  async function submitPhoneAudit(e: React.FormEvent) {
    e.preventDefault();
    if (!auditModal) return;
    setBusy(auditModal.payout.id);
    setToast(null);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "phone_audit",
        payoutId: auditModal.payout.id,
        result: auditModal.result,
        notes: auditNotes.trim(),
      }),
    });
    const json = (await res.json()) as { ok?: boolean; payout?: AgentPayout; message?: string };
    if (res.ok && json.ok && json.payout) {
      setPayouts((prev) => prev.map((p) => (p.id === auditModal.payout.id ? json.payout! : p)));
      setToast({
        tone: "ok",
        text: `30-second phone audit marked as ${auditModal.result.toUpperCase()} for ${auditModal.payout.factory_code}.`,
      });
      setAuditModal(null);
    } else {
      setToast({ tone: "err", text: json.message || "Failed to record phone audit." });
    }
    setBusy(null);
  }

  async function handleUnhold(payout: AgentPayout) {
    setBusy(payout.id);
    setToast(null);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "unhold",
        payoutId: payout.id,
        notes: "Hold lifted after supervisor verification.",
      }),
    });
    const json = (await res.json()) as { ok?: boolean; payout?: AgentPayout; message?: string };
    if (res.ok && json.ok && json.payout) {
      setPayouts((prev) => prev.map((p) => (p.id === payout.id ? json.payout! : p)));
      setToast({ tone: "ok", text: `Lifted hold on ${payout.factory_code} — now pending payout.` });
    } else {
      setToast({ tone: "err", text: json.message || "Could not lift hold." });
    }
    setBusy(null);
  }

  async function submitAdjustAmount(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustModal) return;
    setBusy(adjustModal.id);
    setToast(null);
    const res = await fetch("/api/admin/payouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "adjust_amount",
        payoutId: adjustModal.id,
        amountBdt: Math.max(0, Math.round(adjustAmount)),
        notes: adjustNotes.trim() || undefined,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; payout?: AgentPayout; message?: string };
    if (res.ok && json.ok && json.payout) {
      setPayouts((prev) => prev.map((p) => (p.id === adjustModal.id ? json.payout! : p)));
      setToast({
        tone: "ok",
        text: `Adjusted payout for ${adjustModal.factory_code} to ${formatBDT(json.payout.amount_bdt)}.`,
      });
      setAdjustModal(null);
    } else {
      setToast({ tone: "err", text: json.message || "Could not adjust payout." });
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
    const json = (await res.json()) as { ok?: boolean; paidCount?: number; message?: string };
    if (res.ok && json.ok) {
      const now = new Date().toISOString();
      setPayouts((prev) =>
        prev.map((p) => (ids.includes(p.id) ? { ...p, status: "paid", paid_at: now } : p))
      );
      setToast({
        tone: "ok",
        text: `Released batch payout for ${json.paidCount ?? ids.length} approved visits.`,
      });
    } else {
      setToast({ tone: "err", text: json.message || "Could not release batch." });
    }
    setBusy(null);
  }

  function handleExportCsv() {
    downloadCsv(
      `utpadonindex-payouts-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Agent Code", "Agent Name", "Factory Code", "Factory Name", "Amount (BDT)", "Phone Audit", "Notes", "Status"],
      visible.map((p) => [
        p.agent_code,
        p.agent_name,
        p.factory_code,
        p.factory_name,
        p.amount_bdt,
        p.phone_audit_status,
        p.phone_audit_notes ?? "",
        p.status,
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Agent Payouts &amp; 10% Phone Audit</h1>
          <p className="text-sm text-slate-600">
            Verify 1 in 10 approved factories via a 30-second call, capture call notes, adjust overrides, and release bKash/bank batches.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export bKash CSV
          </Button>
          {canRelease && (
            <Button size="sm" onClick={releaseBatch} disabled={busy !== null || readyToPay.length === 0}>
              <Banknote className="h-4 w-4" aria-hidden="true" />
              Release Batch ({formatBDT(totalReady)})
            </Button>
          )}
        </div>
      </div>

      {toast && (
        <div
          role={toast.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.tone === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.text}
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

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["all", "pending", "held", "paid"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                statusFilter === st
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter payouts by agent"
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
        >
          <option value="all">All Field Agents</option>
          {distinctAgents.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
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
              {visible.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <th className="px-4 py-3 font-semibold text-slate-900">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-emerald-800">
                      <span>{p.agent_code} • {p.factory_code}</span>
                      <Badge tone={p.payout_type === "live_inspection" ? "blue" : "slate"}>
                        {p.payout_type === "live_inspection" ? "Live Inspection" : "Factory Visit"}
                      </Badge>
                    </div>
                    <div>{p.factory_name}</div>
                  </th>
                  <td data-label="Amount" className="px-4 py-3 font-bold tabular-nums">
                    {formatBDT(p.amount_bdt)}
                  </td>
                  <td data-label="Phone Audit" className="px-4 py-3">
                    {p.phone_audit_required || p.phone_audit_status !== "not_required" ? (
                      <Badge
                        tone={
                          p.phone_audit_status === "passed"
                            ? "emerald"
                            : p.phone_audit_status === "failed"
                            ? "rose"
                            : "amber"
                        }
                      >
                        <PhoneCall className="h-3 w-3" aria-hidden="true" />
                        {p.phone_audit_status}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">Not sampled</span>
                    )}
                    {p.phone_audit_notes && (
                      <p className="mt-1 text-[11px] text-slate-600 max-w-[240px]">
                        {p.phone_audit_notes}
                      </p>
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
                    <div className="flex flex-wrap gap-1.5">
                      {canAuditPhone && p.phone_audit_status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => openAuditModal(p, "passed")}
                            disabled={busy !== null}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Pass
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => openAuditModal(p, "failed")}
                            disabled={busy !== null}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Hold
                          </Button>
                        </>
                      )}
                      {canRelease && p.status === "held" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleUnhold(p)}
                          disabled={busy !== null}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Un-hold
                        </Button>
                      )}
                      {canRelease && p.status !== "paid" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustModal(p);
                            setAdjustAmount(p.amount_bdt);
                            setAdjustNotes(p.phone_audit_notes ?? "");
                          }}
                          disabled={busy !== null}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                          Adjust ৳
                        </Button>
                      )}
                      {p.status === "paid" && (
                        <span className="text-xs text-slate-400">Paid</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Phone Audit Notes Modal */}
      <ModalDialog
        open={Boolean(auditModal)}
        onClose={() => setAuditModal(null)}
        title={
          auditModal
            ? `${auditModal.result === "passed" ? "Pass" : "Hold"} 30s Phone Audit — ${auditModal.payout.factory_code}`
            : "Phone Audit"
        }
        description="Record verification notes from your 30-second call with the factory manager."
      >
        {auditModal && (
          <form onSubmit={submitPhoneAudit} className="space-y-4">
            <div>
              <label htmlFor="pa-notes" className="block text-xs font-bold text-slate-700 mb-1">
                Call Verification Notes
              </label>
              <textarea
                id="pa-notes"
                rows={3}
                required
                value={auditNotes}
                onChange={(e) => setAuditNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAuditModal(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={auditModal.result === "failed" ? "danger" : "primary"}
                disabled={busy !== null}
              >
                {auditModal.result === "passed" ? "Confirm Pass" : "Confirm Hold"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Adjust Payout Amount Modal */}
      <ModalDialog
        open={Boolean(adjustModal)}
        onClose={() => setAdjustModal(null)}
        title={adjustModal ? `Adjust Payout — ${adjustModal.factory_code}` : "Adjust Payout"}
        description="Override the BDT payout amount (e.g., bonus or inspection commission) before batch release."
      >
        {adjustModal && (
          <form onSubmit={submitAdjustAmount} className="space-y-4">
            <div>
              <label htmlFor="adj-amt" className="block text-xs font-bold text-slate-700 mb-1">
                Amount (BDT)
              </label>
              <input
                id="adj-amt"
                type="number"
                min={0}
                max={50000}
                required
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="adj-notes" className="block text-xs font-bold text-slate-700 mb-1">
                Reason / Note
              </label>
              <textarea
                id="adj-notes"
                rows={2}
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAdjustModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy !== null}>
                Save Adjustment
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
