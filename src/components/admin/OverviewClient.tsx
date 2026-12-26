"use client";

import * as React from "react";
import Link from "next/link";
import {
  Shield,
  ClipboardCheck,
  Factory,
  Users,
  Banknote,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Tags,
  PhoneCall,
  Video,
  Activity,
  ArrowRight,
  Lock,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { hasPermission } from "@/lib/rbac";
import { formatBDT, formatDhakaDateTime, formatUSD } from "@/lib/utils";
import type { AdminOverviewStats, SessionAuthz } from "@/types/domain";

export function OverviewClient({
  stats: initialStats,
  userName,
  authz,
}: {
  stats: AdminOverviewStats;
  userName: string;
  authz: SessionAuthz;
}) {
  const [stats, setStats] = React.useState(initialStats);
  const [refreshingWa, setRefreshingWa] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const canRefreshWa = hasPermission(authz, "whatsapp.refresh");
  const canViewAuditLogs = hasPermission(authz, "audit_logs.view");

  async function triggerWhatsAppWave() {
    setRefreshingWa(true);
    setToast(null);
    try {
      const res = await fetch("/api/cron/whatsapp-refresh", { method: "POST" });
      const json = (await res.json()) as { ok?: boolean; count?: number; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not trigger WhatsApp wave." });
      } else {
        setToast({
          tone: "ok",
          text: `Dispatched ${json.count ?? 0} Bangla/Banglish 60-day WhatsApp refresh template(s).`,
        });
        const ovRes = await fetch("/api/admin/overview");
        if (ovRes.ok) {
          const ovJson = (await ovRes.json()) as { ok?: boolean; stats?: AdminOverviewStats };
          if (ovJson.ok && ovJson.stats) setStats(ovJson.stats);
        }
      }
    } catch {
      setToast({ tone: "err", text: "Network error triggering WhatsApp wave." });
    } finally {
      setRefreshingWa(false);
    }
  }

  const maxSectorCount = Math.max(1, ...stats.bySector.map((s) => s.count));
  const maxClusterCount = Math.max(1, ...stats.byCluster.map((c) => c.count));

  const actionItems = [
    {
      label: "Pending Factory Audits",
      count: stats.queues.pendingAudits,
      href: "/admin/audits",
      icon: ClipboardCheck,
      desc: "Awaiting split-screen photo & Gemini OCR review",
      tone: stats.queues.pendingAudits > 0 ? "amber" : "emerald",
    },
    {
      label: "Pending Taxonomy Proposals",
      count: stats.queues.pendingTaxonomies,
      href: "/admin/taxonomies",
      icon: Tags,
      desc: "Agent-submitted sectors, clusters or certifications",
      tone: stats.queues.pendingTaxonomies > 0 ? "amber" : "emerald",
    },
    {
      label: "Pending 10% Phone Calls",
      count: stats.queues.pendingPhoneCalls,
      href: "/admin/payouts",
      icon: PhoneCall,
      desc: "Sampled 30-second checks required before payout release",
      tone: stats.queues.pendingPhoneCalls > 0 ? "amber" : "emerald",
    },
    {
      label: "Overdue 60d WhatsApp Refresh",
      count: stats.queues.overdueRefreshes,
      href: "/admin/factories",
      icon: RefreshCw,
      desc: "Opted-in plants due for capacity re-verification",
      tone: stats.queues.overdueRefreshes > 0 ? "rose" : "emerald",
    },
    {
      label: "Cooldown-Capped Contacts (8/30d)",
      count: stats.queues.cooldownContacts,
      href: "/admin/factories",
      icon: Lock,
      desc: "Vendor procurement contacts protected from spam",
      tone: stats.queues.cooldownContacts > 0 ? "blue" : "slate",
    },
    {
      label: "Open $199 Live Inspections",
      count: stats.queues.openInspections,
      href: "/admin/inspections",
      icon: Video,
      desc: "Buyer-booked on-site video walkthrough requests",
      tone: stats.queues.openInspections > 0 ? "blue" : "emerald",
    },
  ] as const;

  const readinessItems = [
    { key: "supabase", label: "Supabase DB & Auth", ok: stats.readiness.supabase },
    { key: "supabaseAdmin", label: "Supabase Service Role", ok: stats.readiness.supabaseAdmin },
    { key: "gemini", label: "Gemini 2.5 Flash AI", ok: stats.readiness.gemini },
    { key: "whatsapp", label: "Meta WhatsApp Cloud API", ok: stats.readiness.whatsapp },
    { key: "sslcommerz", label: "SSLCommerz (BDT)", ok: stats.readiness.sslcommerz },
    { key: "paddle", label: "Paddle MoR (USD)", ok: stats.readiness.paddle },
    { key: "cronSecret", label: "Vercel CRON_SECRET", ok: stats.readiness.cronSecret },
    { key: "demoMode", label: "Interactive Demo Mode", ok: stats.readiness.demoMode, infoOnly: true },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-950">Executive Command Center</h1>
            {authz.roles.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold bg-white"
                style={{ borderColor: r.color, color: r.color }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: r.color }}
                  aria-hidden="true"
                />
                {r.name}
              </span>
            ))}
          </div>
          <p className="text-sm text-slate-600">
            Welcome back, <strong className="text-slate-900">{userName}</strong>. Live overview of verified plants, staff queues, dual-currency revenue, and RBAC health.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasPermission(authz, "audits.view") && (
            <Link
              href="/admin/audits"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Open Audit Queue ({stats.queues.pendingAudits})
            </Link>
          )}
          <Link
            href="/admin/roles"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Shield className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Roles &amp; Permissions
          </Link>
          {canRefreshWa && (
            <Button size="sm" variant="outline" onClick={triggerWhatsAppWave} disabled={refreshingWa}>
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingWa ? "animate-spin" : ""}`} aria-hidden="true" />
              {refreshingWa ? "Sending..." : "Run 60d WA Wave"}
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

      {/* 6 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Verified Factories
              </div>
              <div className="mt-1.5 text-3xl font-extrabold text-slate-950 tabular-nums">
                {stats.factories.approved}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {stats.factories.total} total • {stats.factories.flagged_broker} brokers blocked ({stats.factories.brokerBlockRatePct}%)
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700 border border-emerald-100">
              <Factory className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Pending Audit Queue
              </div>
              <div className="mt-1.5 text-3xl font-extrabold text-amber-700 tabular-nums">
                {stats.factories.pending_audit}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {stats.factories.rejected} rejected • {stats.factories.needs_refresh} needs refresh
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700 border border-amber-100">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Accounts &amp; Staff
              </div>
              <div className="mt-1.5 text-3xl font-extrabold text-slate-950 tabular-nums">
                {stats.users.total}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {stats.users.admins} staff • {stats.users.agents} agents • {stats.users.vendors} vendors • {stats.users.buyers} buyers
              </div>
            </div>
            <div className="rounded-xl bg-sky-50 p-2.5 text-sky-700 border border-sky-100">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Dual-Currency Revenue
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="text-2xl font-extrabold text-emerald-800 tabular-nums">
                  {formatBDT(stats.finance.revenueBdt)}
                </span>
                <span className="text-lg font-extrabold text-slate-800 tabular-nums">
                  {formatUSD(stats.finance.revenueUsd)}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Credits: {stats.finance.creditsIssued} issued • {stats.finance.creditsConsumed} unlocked
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700 border border-emerald-100">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Agent Payouts
              </div>
              <div className="mt-1.5 text-3xl font-extrabold text-slate-950 tabular-nums">
                {formatBDT(stats.finance.pendingPayoutsBdt)}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {stats.finance.pendingPayoutsCount} pending • Paid {formatBDT(stats.finance.paidPayoutsBdt)} • Held {formatBDT(stats.finance.heldPayoutsBdt)}
              </div>
            </div>
            <div className="rounded-xl bg-violet-50 p-2.5 text-violet-700 border border-violet-100">
              <Banknote className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Live Inspections ($199)
              </div>
              <div className="mt-1.5 text-3xl font-extrabold text-slate-950 tabular-nums">
                {stats.finance.openInspectionsCount}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Gross booked: {formatUSD(stats.finance.inspectionsRevenueUsd)}
              </div>
            </div>
            <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700 border border-teal-100">
              <Video className="h-5 w-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action-Required Queues */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4.5 w-4.5 text-amber-600" aria-hidden="true" />
              Action-Required Operational Queues
            </h2>
            {stats.users.suspended > 0 && (
              <Badge tone="rose">{stats.users.suspended} suspended account(s)</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {actionItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className="group flex items-start justify-between gap-3 rounded-xl border border-[#dde5e1] bg-[#f9fbfa] p-4 hover:border-emerald-400 hover:bg-emerald-50/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-slate-700 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-bold text-slate-900 truncate">{item.label}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Badge tone={item.tone}>{item.count}</Badge>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-emerald-700 transition-colors" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </CardContent>
      </Card>

      {/* Distribution Breakdown */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">Factories by Primary Sector</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.bySector.length === 0 ? (
              <p className="text-sm text-slate-500">No factory data recorded yet.</p>
            ) : (
              stats.bySector.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span className="truncate pr-2">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">{item.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${Math.max(8, Math.round((item.count / maxSectorCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">Factories by Industrial Cluster</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.byCluster.length === 0 ? (
              <p className="text-sm text-slate-500">No cluster data recorded yet.</p>
            ) : (
              stats.byCluster.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span className="truncate pr-2">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">{item.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-600"
                      style={{ width: `${Math.max(8, Math.round((item.count / maxClusterCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* System Readiness + Recent Audit Feed */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="h-4.5 w-4.5 text-emerald-700" aria-hidden="true" />
              System &amp; Integration Readiness
            </h2>
          </CardHeader>
          <CardContent className="divide-y divide-[#edf2ef] py-2">
            {readinessItems.map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <span className="font-semibold text-slate-800">{item.label}</span>
                {item.infoOnly ? (
                  <Badge tone={item.ok ? "amber" : "slate"}>{item.ok ? "Active" : "Off"}</Badge>
                ) : (
                  <Badge tone={item.ok ? "emerald" : "slate"}>
                    {item.ok ? "Configured" : "Missing Env"}
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="h-4.5 w-4.5 text-emerald-700" aria-hidden="true" />
              Recent Admin Activity Log
            </h2>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!canViewAuditLogs ? (
              <p className="text-xs text-slate-500">
                Requires <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">audit_logs.view</code> permission to view staff activity trails.
              </p>
            ) : stats.recentAuditLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No admin actions recorded yet.</p>
            ) : (
              stats.recentAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#edf2ef] bg-[#f9fbfa] px-3.5 py-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{log.actor_name}</span>
                      <Badge tone="blue">{log.action}</Badge>
                    </div>
                    {log.target_label && (
                      <div className="text-slate-600 truncate">{log.target_label}</div>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {formatDhakaDateTime(log.created_at)}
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
