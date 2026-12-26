"use client";

import * as React from "react";
import Link from "next/link";
import {
  Search,
  ClipboardList,
  ShieldAlert,
  RotateCcw,
  CheckCircle2,
  Clock,
  Tag,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatDhakaDate } from "@/lib/utils";
import {
  TAXONOMY_CATEGORY_LABELS,
  type FactoryWithContacts,
  type TaxonomyOption,
  type VerificationStatus,
} from "@/types/domain";

type SubTab = "visits" | "proposals";
type StatusFilter = "all" | "action_needed" | VerificationStatus;

function toneForStatus(s: VerificationStatus): "emerald" | "blue" | "amber" | "rose" | "slate" {
  switch (s) {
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

export function SubmissionsClient({
  initialFactories,
  initialProposals,
}: {
  initialFactories: FactoryWithContacts[];
  initialProposals: TaxonomyOption[];
}) {
  const [tab, setTab] = React.useState<SubTab>("visits");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [query, setQuery] = React.useState("");

  const actionNeededCount = initialFactories.filter(
    (f) => f.status === "rejected" || f.status === "needs_refresh"
  ).length;

  const filteredFactories = React.useMemo(() => {
    return initialFactories.filter((f) => {
      if (statusFilter === "action_needed") {
        if (f.status !== "rejected" && f.status !== "needs_refresh") return false;
      } else if (statusFilter !== "all" && f.status !== statusFilter) {
        return false;
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${f.factory_code} ${f.registered_name} ${f.primary_sector} ${f.industrial_cluster}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialFactories, statusFilter, query]);

  const filterChips: Array<{ id: StatusFilter; label: string }> = [
    { id: "all", label: `All (${initialFactories.length})` },
    { id: "action_needed", label: `Action Needed (${actionNeededCount})` },
    { id: "pending_audit", label: "Pending Audit" },
    { id: "approved", label: "Approved" },
    { id: "flagged_broker", label: "Flagged Broker" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            My Submissions &amp; Revisions
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Track audit decisions, read Admin notes, fix &amp; resubmit rejected visits, and monitor taxonomy proposals.
          </p>
        </div>
        <Link
          href="/agent/intake"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
        >
          New Factory Visit
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Sub-tabs */}
      <div role="tablist" aria-label="Submission categories" className="flex gap-1 border-b border-[#d6dfda]">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "visits"}
          onClick={() => setTab("visits")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            tab === "visits"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Factory Visits ({initialFactories.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "proposals"}
          onClick={() => setTab("proposals")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            tab === "proposals"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          My Taxonomy Proposals ({initialProposals.length})
        </button>
      </div>

      {tab === "visits" && (
        <div className="space-y-4">
          {/* Search + Status Chips */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search factory code, name, sector, or cluster..."
                aria-label="Search my submissions"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {filterChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    statusFilter === chip.id
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {filteredFactories.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-slate-500">
                No factory visits match your filter.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredFactories.map((f) => {
                const canRevise = f.status === "rejected" || f.status === "needs_refresh";
                return (
                  <Card
                    key={f.id}
                    className={
                      f.status === "rejected"
                        ? "border-rose-300"
                        : f.status === "needs_refresh"
                        ? "border-amber-300"
                        : ""
                    }
                  >
                    <CardContent className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                              {f.factory_code}
                            </span>
                            <Badge tone={toneForStatus(f.status)}>
                              {f.status === "approved" && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                              {f.status === "pending_audit" && <Clock className="h-3 w-3" aria-hidden="true" />}
                              {f.status === "rejected" && <ShieldAlert className="h-3 w-3" aria-hidden="true" />}
                              {f.status === "needs_refresh" && <RotateCcw className="h-3 w-3" aria-hidden="true" />}
                              {f.status.replace("_", " ")}
                            </Badge>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                                f.broker_risk_score >= 0.5
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              AI Risk: {Math.round(f.broker_risk_score * 100)}%
                            </span>
                            {(f.revision_count ?? 0) > 0 && (
                              <Badge tone="slate">Rev #{f.revision_count}</Badge>
                            )}
                          </div>
                          <h2 className="text-base font-extrabold text-slate-950">
                            {f.registered_name}
                          </h2>
                          <div className="text-xs text-slate-600">
                            {f.primary_sector} • {f.industrial_cluster} • Updated{" "}
                            {formatDhakaDate(f.updated_at)}
                          </div>
                        </div>

                        {canRevise && (
                          <Link
                            href={`/agent/intake?reviseId=${f.id}${f.status === "needs_refresh" ? "&mode=refresh" : ""}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 shrink-0"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            {f.status === "rejected" ? "Fix & Resubmit" : "Re-Verify On-Site"}
                          </Link>
                        )}
                      </div>

                      {f.audit_notes && (
                        <div
                          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                            f.status === "rejected" || f.status === "flagged_broker"
                              ? "border-rose-200 bg-rose-50 text-rose-900"
                              : f.status === "needs_refresh"
                              ? "border-amber-200 bg-amber-50 text-amber-950"
                              : "border-emerald-200 bg-emerald-50 text-emerald-900"
                          }`}
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <div>
                            <strong className="font-bold">Admin Audit Note:</strong> {f.audit_notes}
                          </div>
                        </div>
                      )}

                      {f.ai_extracted_json?.summary && (
                        <div className="text-xs text-slate-600 bg-[#f8fbfa] border border-[#e6ede9] rounded-lg px-3 py-2">
                          <strong className="text-slate-800">AI Check:</strong>{" "}
                          {f.ai_extracted_json.summary}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "proposals" && (
        <div className="space-y-3">
          {initialProposals.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-1.5">
                <Tag className="h-7 w-7 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-800">No taxonomy proposals yet</p>
                <p className="text-xs text-slate-500">
                  Use &ldquo;Propose New&rdquo; inside the Intake wizard whenever you encounter a new sector, cluster, or certification.
                </p>
              </CardContent>
            </Card>
          ) : (
            initialProposals.map((p) => (
              <Card key={p.id}>
                <CardContent className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          p.status === "approved"
                            ? "emerald"
                            : p.status === "rejected"
                            ? "rose"
                            : "amber"
                        }
                      >
                        {p.status}
                      </Badge>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {TAXONOMY_CATEGORY_LABELS[p.category]?.singular ?? p.category}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-950">{p.label}</div>
                    {p.description && <p className="text-xs text-slate-600">{p.description}</p>}
                    {p.review_notes && (
                      <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 mt-1">
                        <strong>Reviewer Note:</strong> {p.review_notes}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {formatDhakaDate(p.created_at)}
                  </span>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
