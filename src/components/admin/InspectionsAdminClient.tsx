"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Video,
  Search,
  Clock,
  CheckCircle2,
  UserCheck,
  ExternalLink,
  AlertTriangle,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { hasPermission } from "@/lib/rbac";
import { formatDhakaDateTime, formatUSD } from "@/lib/utils";
import type {
  ActiveAgentOption,
  InspectionRequest,
  InspectionStatus,
  SessionAuthz,
} from "@/types/domain";

const STATUS_FILTERS: Array<InspectionStatus | "all"> = [
  "all",
  "requested",
  "assigned",
  "in_progress",
  "completed",
  "cancelled",
];

export function InspectionsAdminClient({
  initialInspections,
  activeAgents,
  authz,
}: {
  initialInspections: InspectionRequest[];
  activeAgents: ActiveAgentOption[];
  authz: SessionAuthz;
}) {
  const router = useRouter();
  const [inspections, setInspections] = React.useState(initialInspections);
  const [statusFilter, setStatusFilter] = React.useState<InspectionStatus | "all">("all");
  const [query, setQuery] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Dispatch modal
  const [selected, setSelected] = React.useState<InspectionRequest | null>(null);
  const [agentId, setAgentId] = React.useState("");
  const [nextStatus, setNextStatus] = React.useState<InspectionStatus>("requested");
  const [reportUrl, setReportUrl] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const canManage = hasPermission(authz, "inspections.manage");

  const stats = React.useMemo(() => {
    const requested = inspections.filter((i) => i.status === "requested").length;
    const active = inspections.filter(
      (i) => i.status === "assigned" || i.status === "in_progress"
    ).length;
    const completed = inspections.filter((i) => i.status === "completed").length;
    const revenue = inspections
      .filter((i) => i.status !== "cancelled")
      .reduce((s, i) => s + i.amount_usd, 0);
    return { requested, active, completed, revenue };
  }, [inspections]);

  const filtered = React.useMemo(() => {
    return inspections.filter((ins) => {
      if (statusFilter !== "all" && ins.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = [
          ins.factory_code ?? "",
          ins.factory_name ?? "",
          ins.industrial_cluster ?? "",
          ins.buyer_name ?? "",
          ins.buyer_company ?? "",
          ins.assigned_agent_code ?? "",
          ins.payment_reference ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inspections, statusFilter, query]);

  function openDispatch(ins: InspectionRequest) {
    setSelected(ins);
    setAgentId(ins.assigned_agent_id ?? "");
    setNextStatus(ins.status);
    setReportUrl(ins.report_url ?? "");
    setNotes(ins.checklist_notes ?? "");
  }

  function getSlaBadge(ins: InspectionRequest) {
    if (ins.status === "completed" || ins.status === "cancelled") return null;
    const hoursOld = Math.max(0, (Date.now() - new Date(ins.created_at).getTime()) / 3600000);
    const hoursLeft = Math.round(48 - hoursOld);
    if (hoursLeft <= 0) {
      return (
        <Badge tone="rose">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          SLA Overdue ({Math.abs(hoursLeft)}h)
        </Badge>
      );
    }
    if (ins.status === "requested" && hoursOld >= 24) {
      return (
        <Badge tone="amber">
          <Clock className="h-3 w-3" aria-hidden="true" />
          48h SLA: {hoursLeft}h left
        </Badge>
      );
    }
    return (
      <Badge tone="slate">
        <Clock className="h-3 w-3" aria-hidden="true" />
        48h SLA: {hoursLeft}h left
      </Badge>
    );
  }

  function getStatusTone(status: InspectionStatus): "emerald" | "blue" | "amber" | "rose" | "slate" {
    switch (status) {
      case "completed":
        return "emerald";
      case "assigned":
      case "in_progress":
        return "blue";
      case "requested":
        return "amber";
      case "cancelled":
        return "rose";
    }
  }

  async function handleSaveDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setToast(null);
    try {
      const payload: {
        assignedAgentId: string | null;
        status: InspectionStatus;
        reportUrl: string | null;
        checklistNotes: string | null;
      } = {
        assignedAgentId: agentId || null,
        status:
          agentId && nextStatus === "requested" ? "assigned" : nextStatus,
        reportUrl: reportUrl.trim() || null,
        checklistNotes: notes.trim() || null,
      };

      const res = await fetch(`/api/admin/inspections/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        inspection?: InspectionRequest;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.inspection) {
        setToast({ tone: "err", text: json.message || "Could not update inspection." });
        return;
      }
      setInspections((prev) =>
        prev.map((item) => (item.id === selected.id ? json.inspection! : item))
      );
      setToast({
        tone: "ok",
        text: `Updated ${json.inspection.factory_code || "inspection"} → ${json.inspection.status.toUpperCase()}.`,
      });
      setSelected(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950 flex items-center gap-2.5">
            <Video className="h-6 w-6 text-emerald-700" aria-hidden="true" />
            On-Demand $199 Live Inspection Dispatch
          </h1>
          <p className="text-sm text-slate-600">
            Assign vetted field agents within the 48-hour SLA, track live walkthrough progress, and attach buyer verification reports.
          </p>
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

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Unassigned Requests
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {stats.requested}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Assigned / In Progress
            </div>
            <div className="mt-1 text-2xl font-extrabold text-sky-800 tabular-nums">
              {stats.active}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Completed Reports
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
              {stats.completed}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Gross Revenue
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
              {formatUSD(stats.revenue)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search factory code, buyer, cluster, or payment ref..."
            aria-label="Search inspections"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((st) => (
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
              {st.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Dispatch List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-slate-500">
              No inspection requests match the selected filters.
            </CardContent>
          </Card>
        ) : (
          filtered.map((ins) => (
            <Card key={ins.id} className={ins.status === "requested" ? "border-amber-300" : ""}>
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                        {ins.factory_code || ins.factory_id}
                      </span>
                      <Badge tone={getStatusTone(ins.status)}>
                        {ins.status === "completed" && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                        {ins.status.replace("_", " ")}
                      </Badge>
                      {getSlaBadge(ins)}
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {formatUSD(ins.amount_usd)}
                      </span>
                    </div>
                    <h2 className="text-base font-extrabold text-slate-950">
                      {ins.factory_name || "Factory"}
                    </h2>
                    <div className="text-xs text-slate-600">
                      {ins.industrial_cluster || "Industrial Cluster"} • Window:{" "}
                      <strong className="text-slate-900">{ins.preferred_window}</strong>
                    </div>
                  </div>

                  {canManage && (
                    <Button size="sm" onClick={() => openDispatch(ins)}>
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      Dispatch / Manage
                    </Button>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-[#edf2ef] bg-[#f8fbfa] p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Requesting Buyer
                    </div>
                    <div className="mt-0.5 font-bold text-slate-900">
                      {ins.buyer_name || ins.buyer_id}
                    </div>
                    {ins.buyer_company && (
                      <div className="text-slate-600">{ins.buyer_company}</div>
                    )}
                    <div className="mt-1 font-mono text-[11px] text-slate-500">
                      Ref: {ins.payment_reference || "—"} • {formatDhakaDateTime(ins.created_at)}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#edf2ef] bg-[#f8fbfa] p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Assigned Field Agent
                    </div>
                    {ins.assigned_agent_id ? (
                      <div className="mt-0.5 flex items-center gap-1.5 font-bold text-emerald-900">
                        <UserCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>{ins.assigned_agent_name || "Assigned Agent"}</span>
                        {ins.assigned_agent_code && (
                          <code className="font-mono text-[11px] bg-emerald-100 px-1.5 py-0.5 rounded">
                            {ins.assigned_agent_code}
                          </code>
                        )}
                      </div>
                    ) : (
                      <div className="mt-0.5 font-semibold text-amber-800">
                        Unassigned — assign a field agent to meet 48h SLA
                      </div>
                    )}
                    {ins.report_url && (
                      <a
                        href={ins.report_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                      >
                        View Inspection Report
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>

                {ins.checklist_notes && (
                  <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                    <strong className="text-slate-900">Checklist:</strong> {ins.checklist_notes}
                  </div>
                )}
                {ins.report_summary && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-emerald-950">Agent Field Report</strong>
                      {typeof ins.checkin_distance_m === "number" && (
                        <span className="font-mono text-[10px] font-bold text-emerald-800 bg-white border border-emerald-200 rounded px-1.5 py-0.5">
                          GPS Check-In: {ins.checkin_distance_m}m
                        </span>
                      )}
                    </div>
                    <p className="text-emerald-900">{ins.report_summary}</p>
                    {ins.report_checklist && ins.report_checklist.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {ins.report_checklist.map((item) => (
                          <span
                            key={item.key}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              item.result === "pass"
                                ? "bg-emerald-700 text-white"
                                : item.result === "flag"
                                ? "bg-rose-600 text-white"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {item.result.toUpperCase()}: {item.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Dispatch & Fulfillment Modal */}
      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Dispatch — ${selected?.factory_code ?? ""} ${selected?.factory_name ?? ""}`}
        description="Assign an active ground agent, advance inspection status, and attach the buyer report link."
      >
        {selected && (
          <form onSubmit={handleSaveDispatch} className="space-y-4">
            <div>
              <label htmlFor="disp-agent" className="block text-xs font-bold text-slate-700 mb-1">
                Assigned Field Agent
              </label>
              <select
                id="disp-agent"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {activeAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name} {a.agent_code ? `(${a.agent_code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="disp-status" className="block text-xs font-bold text-slate-700 mb-1">
                Inspection Status
              </label>
              <select
                id="disp-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as InspectionStatus)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="requested">Requested</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label htmlFor="disp-report" className="block text-xs font-bold text-slate-700 mb-1">
                Completed Report URL <span className="font-normal text-slate-500">(https://...)</span>
              </label>
              <input
                id="disp-report"
                type="url"
                value={reportUrl}
                onChange={(e) => setReportUrl(e.target.value)}
                placeholder="https://reports.utpadonindex.com/insp-..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="disp-notes" className="block text-xs font-bold text-slate-700 mb-1">
                Checklist / Fulfillment Notes
              </label>
              <textarea
                id="disp-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save Dispatch"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
