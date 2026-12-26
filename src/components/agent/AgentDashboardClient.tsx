"use client";

import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ClipboardPlus,
  Radar,
  Video,
  IdCard,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  ArrowRight,
  CloudUpload,
  Wallet,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatBDT, formatDhakaDate } from "@/lib/utils";
import type { AgentDashboardData, VerificationStatus } from "@/types/domain";

function statusBadgeTone(
  status: VerificationStatus
): "emerald" | "amber" | "rose" | "blue" | "slate" {
  switch (status) {
    case "approved":
      return "emerald";
    case "pending_audit":
      return "blue";
    case "needs_refresh":
      return "amber";
    case "rejected":
    case "flagged_broker":
      return "rose";
  }
}

export function AgentDashboardClient({ data }: { data: AgentDashboardData }) {
  const draftCount =
    useLiveQuery(async () => {
      try {
        return await getFieldDB()
          .draftVisits.where("status")
          .anyOf("draft", "queued", "failed")
          .count();
      } catch {
        return 0;
      }
    }, []) ?? 0;

  const progressPct = Math.min(
    100,
    Math.round((data.todaySubmissions / Math.max(1, data.dailyTarget)) * 100)
  );

  const totalActionItems =
    data.actionNeeded.inspections.length +
    data.actionNeeded.revisions.length +
    data.actionNeeded.heldPayouts.length +
    draftCount;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-emerald-900/20 bg-gradient-to-br from-[#061a14] via-[#0a2d22] to-[#0f3f30] p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                {data.profile.agent_code || "UIX-AGT-04"}
              </span>
              {data.profile.primary_cluster && (
                <span className="text-xs text-emerald-100/80 truncate">
                  {data.profile.primary_cluster}
                </span>
              )}
              {data.streakDays > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/30">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  {data.streakDays}d streak
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Field Command Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/80 max-w-2xl">
              {formatBDT(data.rates.agent_payout_bdt)} per approved visit •{" "}
              {formatBDT(data.rates.inspection_payout_bdt)} per completed live inspection • GPS limit ±
              {data.rates.max_gps_accuracy_m}m
            </p>
          </div>

          {/* Daily Target Meter */}
          <div className="w-full lg:w-72 rounded-xl border border-white/10 bg-white/5 p-4 space-y-2 shrink-0">
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Daily Visit Target
                </div>
                <div className="text-xl font-extrabold tabular-nums">
                  {data.todaySubmissions}
                  <span className="text-sm font-medium text-emerald-200/75">
                    {" "}
                    / {data.dailyTarget} today
                  </span>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-300">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-black/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="text-[11px] text-emerald-100/75">
              {data.monthSubmissions} visits logged this month
            </div>
          </div>
        </div>

        {/* Quick Launch Bar */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Link
            href="/agent/intake"
            className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-400 transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <ClipboardPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              New Factory Visit
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>
          <Link
            href="/agent/radar"
            className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <Radar className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              Nearby Radar
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </Link>
          <Link
            href="/agent/inspections"
            className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <Video className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
              Live Inspections
            </span>
            {data.actionNeeded.inspections.length > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                {data.actionNeeded.inspections.length}
              </span>
            )}
          </Link>
          <Link
            href="/agent/profile"
            className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <IdCard className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              Digital Gate ID
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span>Approval Rate</span>
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
              {data.approvalRatePct}%
            </div>
            <div className="text-[11px] text-slate-500">
              {data.statusCounts.approved} approved • {data.statusCounts.pending_audit} pending
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Pending Payout
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {formatBDT(data.earnings.pendingBdt)}
            </div>
            <div className="text-[11px] text-slate-500">
              {data.earnings.completedInspections} live audit(s) done
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Held (Phone Audit)
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
              {formatBDT(data.earnings.heldBdt)}
            </div>
            <div className="text-[11px] text-slate-500">
              {data.actionNeeded.heldPayouts.length} payout(s) on hold
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Paid Out
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
              {formatBDT(data.earnings.paidBdt)}
            </div>
            <div className="text-[11px] text-slate-500">
              {data.profile.payout_method
                ? `${data.profile.payout_method.toUpperCase()} configured`
                : "Set payout in ID & Payout"}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Action Required & Recent Submissions */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-950 flex items-center gap-2">
              <AlertTriangle className="h-4.5 w-4.5 text-amber-600" aria-hidden="true" />
              Action Required
              {totalActionItems > 0 && <Badge tone="amber">{totalActionItems}</Badge>}
            </h2>
          </div>

          {totalActionItems === 0 ? (
            <Card>
              <CardContent className="py-10 text-center space-y-1.5">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-900">All clear — no blockers right now</p>
                <p className="text-xs text-slate-500">
                  Start a new factory visit or check Nearby Radar for overdue refreshes.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {/* Offline drafts alert */}
              {draftCount > 0 && (
                <Card className="border-amber-300 bg-amber-50/50">
                  <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <CloudUpload className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {draftCount} local draft{draftCount > 1 ? "s" : ""} waiting in Offline Queue
                        </div>
                        <p className="text-xs text-slate-600">
                          Resume unfinished drafts or sync completed captures to submit for audit.
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/agent/queue"
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      Open Queue
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              )}

              {/* Assigned Live Inspections */}
              {data.actionNeeded.inspections.map((ins) => (
                <Card key={ins.id} className="border-sky-300 bg-sky-50/40">
                  <CardContent className="p-4 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="blue">
                          <Video className="h-3 w-3" aria-hidden="true" />
                          {ins.status === "in_progress" ? "In Progress" : "Assigned Inspection"}
                        </Badge>
                        <span className="font-mono text-xs font-bold text-emerald-800">
                          {ins.factory_code}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Bonus: {formatBDT(data.rates.inspection_payout_bdt)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-950">{ins.factory_name}</div>
                      <div className="text-xs text-slate-600">
                        {ins.industrial_cluster} • Window: <strong>{ins.preferred_window}</strong>
                      </div>
                    </div>
                    <Link
                      href="/agent/inspections"
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 shrink-0"
                    >
                      {ins.status === "in_progress" ? "Complete Report" : "Check In"}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              ))}

              {/* Rejected & Needs Refresh Visits */}
              {data.actionNeeded.revisions.map((rev) => (
                <Card
                  key={rev.id}
                  className={
                    rev.status === "rejected"
                      ? "border-rose-300 bg-rose-50/40"
                      : "border-amber-300 bg-amber-50/40"
                  }
                >
                  <CardContent className="p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={rev.status === "rejected" ? "rose" : "amber"}>
                            {rev.status === "rejected" ? (
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            )}
                            {rev.status === "rejected" ? "Rejected — Fix" : "Needs Refresh"}
                          </Badge>
                          <span className="font-mono text-xs font-bold text-slate-700">
                            {rev.factory_code}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-slate-950">{rev.registered_name}</div>
                        <div className="text-xs text-slate-600">{rev.industrial_cluster}</div>
                      </div>
                      <Link
                        href={`/agent/intake?reviseId=${rev.id}${rev.status === "needs_refresh" ? "&mode=refresh" : ""}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 shrink-0"
                      >
                        {rev.status === "rejected" ? "Fix & Resubmit" : "Re-Verify"}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                    {rev.audit_notes && (
                      <div className="rounded-lg border border-black/10 bg-white/80 px-3 py-2 text-xs text-slate-700">
                        <strong className="text-slate-900">Admin Note:</strong> {rev.audit_notes}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}

              {/* Held Payouts */}
              {data.actionNeeded.heldPayouts.map((pay) => (
                <Card key={pay.id} className="border-rose-200 bg-white">
                  <CardContent className="p-4 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="rose">
                          <Wallet className="h-3 w-3" aria-hidden="true" />
                          Payout Held • {formatBDT(pay.amount_bdt)}
                        </Badge>
                        <span className="font-mono text-xs font-bold text-slate-600">
                          {pay.factory_code}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900">{pay.factory_name}</div>
                      {pay.phone_audit_notes && (
                        <p className="text-xs text-rose-800">{pay.phone_audit_notes}</p>
                      )}
                    </div>
                    <Link
                      href="/agent/earnings"
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline shrink-0"
                    >
                      View Ledger
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Recent Submissions */}
        <Card className="lg:col-span-5 h-fit">
          <CardHeader className="flex flex-row items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-950">Recent Visits</h2>
            <Link
              href="/agent/submissions"
              className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#edf2ef] p-0">
            {data.recentSubmissions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No visits submitted yet. Start your first verification from Intake.
              </div>
            ) : (
              data.recentSubmissions.map((f) => (
                <div key={f.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-800">
                        {f.factory_code}
                      </span>
                      <Badge tone={statusBadgeTone(f.status)}>
                        {f.status.replace("_", " ")}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                      {f.registered_name}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{formatDhakaDate(f.updated_at)}</span>
                      <span>•</span>
                      <span className="truncate">{f.primary_sector}</span>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 ${
                      f.broker_risk_score >= 0.5 ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {Math.round(f.broker_risk_score * 100)}% risk
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
