"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Wallet, ArrowRight, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { downloadCsv, formatBDT, formatDhakaDate } from "@/lib/utils";
import type { AgentPayout, PayoutType, PlatformSettings, Profile } from "@/types/domain";

export function AgentEarningsClient({
  payouts,
  settings,
  profile,
}: {
  payouts: AgentPayout[];
  settings: PlatformSettings;
  profile: Profile | null;
}) {
  const [statusFilter, setStatusFilter] = React.useState<"all" | AgentPayout["status"]>("all");
  const [typeFilter, setTypeFilter] = React.useState<"all" | PayoutType>("all");

  const totalPaid = payouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount_bdt, 0);
  const totalPending = payouts
    .filter((p) => p.status === "pending" || p.status === "batched")
    .reduce((sum, p) => sum + p.amount_bdt, 0);
  const totalHeld = payouts
    .filter((p) => p.status === "held")
    .reduce((sum, p) => sum + p.amount_bdt, 0);

  const visible = React.useMemo(() => {
    return payouts.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      const pType = p.payout_type ?? "factory_visit";
      if (typeFilter !== "all" && pType !== typeFilter) return false;
      return true;
    });
  }, [payouts, statusFilter, typeFilter]);

  function handleExportCsv() {
    downloadCsv(
      `utpadonindex-agent-earnings-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Date", "Type", "Factory Code", "Factory Name", "Amount (BDT)", "Phone Audit", "Notes", "Status"],
      visible.map((p) => [
        p.paid_at || p.created_at,
        p.payout_type === "live_inspection" ? "Live Inspection" : "Factory Visit",
        p.factory_code ?? "",
        p.factory_name ?? "",
        p.amount_bdt,
        p.phone_audit_status,
        p.phone_audit_notes ?? "",
        p.status,
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            Agent Earnings &amp; Payout Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            {formatBDT(settings.agent_payout_bdt)} per Admin-approved factory visit •{" "}
            {formatBDT(settings.inspection_payout_bdt)} per completed live inspection
          </p>
        </div>

        <Button size="sm" variant="outline" onClick={handleExportCsv}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {/* Payout Destination Banner */}
      <Card className={profile?.payout_account ? "border-emerald-200 bg-emerald-50/40" : "border-amber-300 bg-amber-50/40"}>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          {profile?.payout_account ? (
            <div>
              <div className="font-bold text-emerald-950 uppercase tracking-wider text-[10px]">
                Payout Destination
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900">
                {(profile.payout_method || "bkash").toUpperCase()} • {profile.payout_account}
                {profile.payout_account_name ? ` (${profile.payout_account_name})` : ""}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-amber-950 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add your bKash, Nagad, or bank account to receive monthly releases.</span>
            </div>
          )}
          <Link
            href="/agent/profile"
            className="inline-flex items-center gap-1 font-bold text-emerald-800 hover:underline"
          >
            {profile?.payout_account ? "Manage Payout" : "Set Up Payout"}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </CardContent>
      </Card>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Total Entries</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
              {payouts.length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Pending Payout</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {formatBDT(totalPending)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Held (Audit Review)</div>
            <div className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
              {formatBDT(totalHeld)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Total Paid</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
              {formatBDT(totalPaid)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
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
          aria-label="Filter by payout type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as "all" | PayoutType)}
          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold"
        >
          <option value="all">All Types</option>
          <option value="factory_visit">Factory Visits</option>
          <option value="live_inspection">Live Inspections</option>
        </select>
      </div>

      <Card>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="earnings-table-caption"
          className="uix-table-region"
        >
          <table className="uix-table-stack text-left text-sm">
            <caption id="earnings-table-caption" className="visually-hidden">
              Agent payout ledger per approved factory visit and completed live inspection
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Factory &amp; Type</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Amount</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Phone Audit &amp; Notes</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                    No payout entries match your selected filter.
                  </td>
                </tr>
              ) : (
                visible.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <th className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-emerald-800">{p.factory_code}</span>
                        <Badge tone={p.payout_type === "live_inspection" ? "blue" : "slate"}>
                          {p.payout_type === "live_inspection" ? "Live Inspection" : "Factory Visit"}
                        </Badge>
                      </div>
                      <div className="mt-0.5 text-sm">{p.factory_name}</div>
                    </th>
                    <td data-label="Amount" className="px-4 py-3 font-bold tabular-nums">
                      {formatBDT(p.amount_bdt)}
                    </td>
                    <td data-label="Phone Audit" className="px-4 py-3 text-xs">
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
                          {settings.phone_audit_sample_pct}% Sample: {p.phone_audit_status}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                      {p.phone_audit_notes && (
                        <p className="mt-1 text-[11px] text-slate-600 max-w-[260px]">
                          {p.phone_audit_notes}
                        </p>
                      )}
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <Badge
                        tone={
                          p.status === "paid"
                            ? "emerald"
                            : p.status === "held"
                            ? "rose"
                            : "amber"
                        }
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td data-label="Date" className="px-4 py-3 text-xs text-slate-600">
                      {formatDhakaDate(p.paid_at || p.created_at)}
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
