"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Settings,
  CheckCircle2,
  Activity,
  Save,
  RotateCcw,
  RefreshCw,
  Download,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { hasPermission } from "@/lib/rbac";
import { downloadCsv, formatDhakaDateTime } from "@/lib/utils";
import type {
  AdminAuditLog,
  AdminOverviewStats,
  PlatformSettings,
  SessionAuthz,
} from "@/types/domain";

type SettingsTab = "guardrails" | "health" | "logs";

const DEFAULTS = {
  agent_payout_bdt: 250,
  inspection_payout_bdt: 1500,
  vendor_spam_cap_30d: 8,
  max_gps_accuracy_m: 150,
  duplicate_radius_m: 50,
  phone_audit_sample_pct: 10,
  whatsapp_refresh_days: 60,
  inspection_fee_usd: 199,
  broker_risk_alert_threshold: 0.5,
};

export function SettingsAdminClient({
  initialSettings,
  readiness,
  initialLogs,
  authz,
}: {
  initialSettings: PlatformSettings;
  readiness: AdminOverviewStats["readiness"];
  initialLogs: AdminAuditLog[];
  authz: SessionAuthz;
}) {
  const router = useRouter();
  const canManageSettings = hasPermission(authz, "settings.manage");
  const canViewLogs = hasPermission(authz, "audit_logs.view");

  const [tab, setTab] = React.useState<SettingsTab>(canManageSettings ? "guardrails" : "logs");
  const [form, setForm] = React.useState({
    agent_payout_bdt: initialSettings.agent_payout_bdt,
    inspection_payout_bdt: initialSettings.inspection_payout_bdt,
    vendor_spam_cap_30d: initialSettings.vendor_spam_cap_30d,
    max_gps_accuracy_m: initialSettings.max_gps_accuracy_m,
    duplicate_radius_m: initialSettings.duplicate_radius_m,
    phone_audit_sample_pct: initialSettings.phone_audit_sample_pct,
    whatsapp_refresh_days: initialSettings.whatsapp_refresh_days,
    inspection_fee_usd: initialSettings.inspection_fee_usd,
    broker_risk_alert_threshold: initialSettings.broker_risk_alert_threshold,
  });
  const [saving, setSaving] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Audit log filter state
  const [logs, setLogs] = React.useState(initialLogs);
  const [logQuery, setLogQuery] = React.useState("");
  const [targetFilter, setTargetFilter] = React.useState("all");
  const [loadingLogs, setLoadingLogs] = React.useState(false);

  async function refreshLogs(nextTarget?: string, nextQuery?: string) {
    if (!canViewLogs) return;
    setLoadingLogs(true);
    try {
      const sp = new URLSearchParams();
      sp.set("limit", "100");
      const tf = nextTarget ?? targetFilter;
      const q = nextQuery ?? logQuery;
      if (tf && tf !== "all") sp.set("targetType", tf);
      if (q.trim()) sp.set("q", q.trim());
      const res = await fetch(`/api/admin/audit-logs?${sp.toString()}`);
      const json = (await res.json()) as { ok?: boolean; logs?: AdminAuditLog[] };
      if (res.ok && json.ok && json.logs) {
        setLogs(json.logs);
      }
    } finally {
      setLoadingLogs(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageSettings) return;
    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        settings?: PlatformSettings;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.settings) {
        setToast({ tone: "err", text: json.message || "Could not save platform settings." });
        return;
      }
      setForm({
        agent_payout_bdt: json.settings.agent_payout_bdt,
        inspection_payout_bdt: json.settings.inspection_payout_bdt,
        vendor_spam_cap_30d: json.settings.vendor_spam_cap_30d,
        max_gps_accuracy_m: json.settings.max_gps_accuracy_m,
        duplicate_radius_m: json.settings.duplicate_radius_m,
        phone_audit_sample_pct: json.settings.phone_audit_sample_pct,
        whatsapp_refresh_days: json.settings.whatsapp_refresh_days,
        inspection_fee_usd: json.settings.inspection_fee_usd,
        broker_risk_alert_threshold: json.settings.broker_risk_alert_threshold,
      });
      setToast({ tone: "ok", text: "Platform operational guardrails saved and logged." });
      await refreshLogs();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  function handleExportLogsCsv() {
    downloadCsv(
      `utpadonindex-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Timestamp", "Actor", "Action", "Target Type", "Target Label", "Metadata"],
      logs.map((l) => [
        l.created_at,
        l.actor_name,
        l.action,
        l.target_type,
        l.target_label ?? "",
        JSON.stringify(l.metadata ?? {}),
      ])
    );
  }

  const readinessItems = [
    { key: "supabase", label: "Supabase DB & Auth", desc: "NEXT_PUBLIC_SUPABASE_URL + ANON_KEY", ok: readiness.supabase },
    { key: "supabaseAdmin", label: "Supabase Service Role", desc: "Server-side admin client & RPCs", ok: readiness.supabaseAdmin },
    { key: "gemini", label: "Gemini 2.5 Flash AI", desc: "OCR, voice notes & RFQ embeddings", ok: readiness.gemini },
    { key: "whatsapp", label: "Meta WhatsApp Cloud API", desc: "60-day Bangla/Banglish refresh templates", ok: readiness.whatsapp },
    { key: "sslcommerz", label: "SSLCommerz (BDT)", desc: "Local bKash / Nagad / card checkout", ok: readiness.sslcommerz },
    { key: "paddle", label: "Paddle MoR (USD)", desc: "Global buyer subscriptions & inspections", ok: readiness.paddle },
    { key: "cronSecret", label: "Vercel CRON_SECRET", desc: "Scheduled refresh endpoint protection", ok: readiness.cronSecret },
    { key: "demoMode", label: "Interactive Demo Mode", desc: "ENABLE_DEMO_MODE fallback state", ok: readiness.demoMode, infoOnly: true },
  ];

  const distinctTargets = ["all", "factory", "user", "role", "inspection", "payout", "billing", "taxonomy", "whatsapp", "settings", "contact"];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950 flex items-center gap-2.5">
          <Settings className="h-6 w-6 text-emerald-700" aria-hidden="true" />
          Platform Settings &amp; Audit Log
        </h1>
        <p className="text-sm text-slate-600">
          Tune live anti-fraud guardrails, monitor integration readiness (booleans only), and review the immutable staff activity trail.
        </p>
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

      {/* Tabs */}
      <div role="tablist" aria-label="Settings sections" className="flex flex-wrap gap-1 border-b border-[#dde5e1]">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "guardrails"}
          onClick={() => setTab("guardrails")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            tab === "guardrails"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Operational Guardrails
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "health"}
          onClick={() => setTab("health")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            tab === "health"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Integration Health
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "logs"}
          onClick={() => {
            setTab("logs");
            void refreshLogs();
          }}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            tab === "logs"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Admin Audit Log ({logs.length})
        </button>
      </div>

      {/* Operational Guardrails Tab */}
      {tab === "guardrails" && (
        <Card>
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">Live Operational Thresholds</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="set-payout" className="block text-xs font-bold text-slate-700 mb-1">
                    Agent Payout per Approved Visit (৳ BDT)
                  </label>
                  <input
                    id="set-payout"
                    type="number"
                    min={0}
                    max={50000}
                    disabled={!canManageSettings}
                    value={form.agent_payout_bdt}
                    onChange={(e) => setForm({ ...form, agent_payout_bdt: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-spam" className="block text-xs font-bold text-slate-700 mb-1">
                    Vendor Spam Cap (Unlocks / 30d)
                  </label>
                  <input
                    id="set-spam"
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageSettings}
                    value={form.vendor_spam_cap_30d}
                    onChange={(e) => setForm({ ...form, vendor_spam_cap_30d: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-gps" className="block text-xs font-bold text-slate-700 mb-1">
                    Max GPS Accuracy Allowed (meters)
                  </label>
                  <input
                    id="set-gps"
                    type="number"
                    min={10}
                    max={5000}
                    disabled={!canManageSettings}
                    value={form.max_gps_accuracy_m}
                    onChange={(e) => setForm({ ...form, max_gps_accuracy_m: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-dup" className="block text-xs font-bold text-slate-700 mb-1">
                    Duplicate Check Radius (meters)
                  </label>
                  <input
                    id="set-dup"
                    type="number"
                    min={5}
                    max={5000}
                    disabled={!canManageSettings}
                    value={form.duplicate_radius_m}
                    onChange={(e) => setForm({ ...form, duplicate_radius_m: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-phone" className="block text-xs font-bold text-slate-700 mb-1">
                    Phone Audit Sample Rate (%)
                  </label>
                  <input
                    id="set-phone"
                    type="number"
                    min={0}
                    max={100}
                    disabled={!canManageSettings}
                    value={form.phone_audit_sample_pct}
                    onChange={(e) => setForm({ ...form, phone_audit_sample_pct: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-wa" className="block text-xs font-bold text-slate-700 mb-1">
                    WhatsApp Refresh Interval (days)
                  </label>
                  <input
                    id="set-wa"
                    type="number"
                    min={7}
                    max={365}
                    disabled={!canManageSettings}
                    value={form.whatsapp_refresh_days}
                    onChange={(e) => setForm({ ...form, whatsapp_refresh_days: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-insp" className="block text-xs font-bold text-slate-700 mb-1">
                    Live Inspection Fee ($ USD)
                  </label>
                  <input
                    id="set-insp"
                    type="number"
                    min={0}
                    max={5000}
                    disabled={!canManageSettings}
                    value={form.inspection_fee_usd}
                    onChange={(e) => setForm({ ...form, inspection_fee_usd: Number(e.target.value) })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-insp-payout" className="block text-xs font-bold text-slate-700 mb-1">
                    Live Inspection Bonus (৳ BDT)
                  </label>
                  <input
                    id="set-insp-payout"
                    type="number"
                    min={0}
                    max={100000}
                    disabled={!canManageSettings}
                    value={form.inspection_payout_bdt}
                    onChange={(e) =>
                      setForm({ ...form, inspection_payout_bdt: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label htmlFor="set-broker" className="block text-xs font-bold text-slate-700 mb-1">
                    Broker Risk Alert Threshold (0–1)
                  </label>
                  <input
                    id="set-broker"
                    type="number"
                    step="0.05"
                    min={0}
                    max={1}
                    disabled={!canManageSettings}
                    value={form.broker_risk_alert_threshold}
                    onChange={(e) =>
                      setForm({ ...form, broker_risk_alert_threshold: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf2ef] pt-4">
                <p className="text-xs text-slate-500">
                  Changes apply immediately to new agent submissions, approvals, and WhatsApp refresh waves.
                </p>
                {canManageSettings && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setForm({ ...DEFAULTS })}
                      disabled={saving}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset Defaults
                    </Button>
                    <Button type="submit" size="sm" disabled={saving}>
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {saving ? "Saving..." : "Save Settings"}
                    </Button>
                  </div>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Integration Health Tab */}
      {tab === "health" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {readinessItems.map((item) => (
            <Card key={item.key}>
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${item.ok ? "text-emerald-600" : "text-slate-400"}`}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-bold text-slate-900">{item.label}</span>
                  </div>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                </div>
                {item.infoOnly ? (
                  <Badge tone={item.ok ? "amber" : "slate"}>{item.ok ? "Active" : "Off"}</Badge>
                ) : (
                  <Badge tone={item.ok ? "emerald" : "slate"}>
                    {item.ok ? "Configured" : "Missing Env"}
                  </Badge>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Immutable Audit Log Tab */}
      {tab === "logs" && (
        <div className="space-y-4">
          {!canViewLogs ? (
            <Card>
              <CardContent className="p-6 text-sm text-slate-600">
                Viewing the audit log requires <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">audit_logs.view</code> permission.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="search"
                      value={logQuery}
                      onChange={(e) => setLogQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void refreshLogs(targetFilter, logQuery);
                      }}
                      placeholder="Filter actor, action, target..."
                      aria-label="Filter audit logs"
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
                    />
                  </div>
                  <select
                    aria-label="Filter by target type"
                    value={targetFilter}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTargetFilter(v);
                      void refreshLogs(v, logQuery);
                    }}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold capitalize"
                  >
                    {distinctTargets.map((t) => (
                      <option key={t} value={t}>
                        {t === "all" ? "All Targets" : t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={loadingLogs}
                    onClick={() => void refreshLogs()}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? "animate-spin" : ""}`} aria-hidden="true" />
                    Refresh
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleExportLogsCsv}>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export CSV
                  </Button>
                </div>
              </div>

              <Card>
                <div tabIndex={0} role="region" aria-labelledby="audit-logs-caption" className="uix-table-region">
                  <table className="uix-table-stack text-left text-sm">
                    <caption id="audit-logs-caption" className="visually-hidden">
                      Immutable chronological admin audit logs
                    </caption>
                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 border-b border-[#dde5e1]">Time (BST)</th>
                        <th className="px-4 py-3 border-b border-[#dde5e1]">Actor</th>
                        <th className="px-4 py-3 border-b border-[#dde5e1]">Action</th>
                        <th className="px-4 py-3 border-b border-[#dde5e1]">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf2ef] text-xs">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                            <Activity className="h-6 w-6 mx-auto mb-1 text-slate-400" aria-hidden="true" />
                            No audit log entries match your filter.
                          </td>
                        </tr>
                      ) : (
                        logs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td data-label="Time" className="px-4 py-3 text-slate-500 whitespace-nowrap">
                              {formatDhakaDateTime(log.created_at)}
                            </td>
                            <th className="px-4 py-3 font-bold text-slate-900">
                              {log.actor_name}
                            </th>
                            <td data-label="Action" className="px-4 py-3">
                              <Badge tone="blue">{log.action}</Badge>
                            </td>
                            <td data-label="Target" className="px-4 py-3 text-slate-700">
                              <span className="font-mono text-[10px] uppercase text-slate-400 mr-1.5">
                                {log.target_type}
                              </span>
                              <span>{log.target_label || log.target_id || "—"}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
