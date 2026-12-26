"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ShieldAlert,
  XCircle,
  Sparkles,
  MapPin,
  AlertTriangle,
  ExternalLink,
  ZoomIn,
  Wand2,
  Edit3,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { BrokerRiskBadge, VerificationBadge } from "@/components/shared/VerificationBadge";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";
import type {
  FactoryEvidence,
  FactoryWithContacts,
  SessionAuthz,
  VerificationStatus,
} from "@/types/domain";
import { formatDhakaDate } from "@/lib/utils";

type QueueTab = "pending_audit" | "needs_refresh" | "flagged_broker" | "rejected";

const QUEUE_TABS: Array<{ id: QueueTab; label: string }> = [
  { id: "pending_audit", label: "Pending Audit" },
  { id: "needs_refresh", label: "Needs Refresh" },
  { id: "flagged_broker", label: "Flagged Broker" },
  { id: "rejected", label: "Rejected" },
];

export function AuditQueueClient({
  initialFactories,
  authz,
}: {
  initialFactories: FactoryWithContacts[];
  authz: SessionAuthz;
}) {
  const router = useRouter();
  const [allFactories, setAllFactories] = React.useState(initialFactories);
  const [queueTab, setQueueTab] = React.useState<QueueTab>("pending_audit");
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [lightbox, setLightbox] = React.useState<FactoryEvidence | null>(null);

  // Quick-edit inline state
  const [quickEditOpen, setQuickEditOpen] = React.useState(false);
  const [editName, setEditName] = React.useState("");
  const [editAddress, setEditAddress] = React.useState("");

  const canDecide = hasPermission(authz, "audits.decide");
  const canCorrect = hasAnyPermission(authz, ["audits.decide", "factories.edit"]);

  const factories = React.useMemo(
    () => allFactories.filter((f) => f.status === queueTab),
    [allFactories, queueTab]
  );

  const selected = factories.find((f) => f.id === selectedId) ?? factories[0];

  React.useEffect(() => {
    if (!selected) return;
    setEditName(selected.registered_name);
    setEditAddress(selected.physical_address ?? "");
    setQuickEditOpen(false);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runDecision(action: "approve" | "reject" | "flag_broker") {
    if (!selected || !canDecide) return;
    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factoryId: selected.id,
          action,
          auditNotes:
            notes.trim() ||
            (action === "approve"
              ? "Approved after split-screen photo & OCR check."
              : action === "flag_broker"
              ? "Flagged as buying house / broker."
              : "Re-visit required for clearer evidence."),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        factory?: FactoryWithContacts;
      };
      if (!res.ok || !json.ok) {
        setMessage({ tone: "err", text: json.message || "Audit action failed." });
        return;
      }

      const nextStatus: VerificationStatus =
        action === "approve"
          ? "approved"
          : action === "flag_broker"
          ? "flagged_broker"
          : "rejected";

      setAllFactories((prev) =>
        prev.map((f) => (f.id === selected.id ? { ...f, status: nextStatus } : f))
      );
      setSelectedId("");
      setNotes("");
      setMessage({
        tone: "ok",
        text: `${selected.factory_code} marked as ${action.toUpperCase()}.${
          action === "approve" ? " Payout ledger entry (৳250) created & embedding queued." : ""
        }`,
      });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleRerunOcr() {
    if (!selected || !canDecide) return;
    setBusy("ocr");
    setMessage(null);
    try {
      const res = await fetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factoryId: selected.id }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        broker_risk_score?: number;
        ai_extracted_json?: FactoryWithContacts["ai_extracted_json"];
      };
      if (!res.ok || !json.ok) {
        setMessage({ tone: "err", text: "AI OCR re-run failed." });
        return;
      }
      setAllFactories((prev) =>
        prev.map((f) =>
          f.id === selected.id
            ? {
                ...f,
                broker_risk_score: json.broker_risk_score ?? f.broker_risk_score,
                ai_extracted_json: json.ai_extracted_json ?? f.ai_extracted_json,
              }
            : f
        )
      );
      setMessage({ tone: "ok", text: `Gemini Vision OCR refreshed for ${selected.factory_code}.` });
    } finally {
      setBusy(null);
    }
  }

  async function applyInlineCorrection(patch: { registered_name?: string; physical_address?: string }) {
    if (!selected || !canCorrect) return;
    setBusy("correct");
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/factories/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        factory?: FactoryWithContacts;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.factory) {
        setMessage({ tone: "err", text: json.message || "Could not apply correction." });
        return;
      }
      setAllFactories((prev) =>
        prev.map((f) => (f.id === selected.id ? json.factory! : f))
      );
      setQuickEditOpen(false);
      setMessage({ tone: "ok", text: `Updated record details for ${selected.factory_code}.` });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const comparisons = selected?.ai_extracted_json?.field_comparisons ?? [];
  const reasons = selected?.ai_extracted_json?.broker_risk_reasons ?? [];
  const riskPct = selected ? Math.round(selected.broker_risk_score * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Split-Screen Audit Queue</h1>
          <p className="text-sm text-slate-600">
            Verify watermarked gate/floor evidence against Gemini 2.5 Flash OCR before publishing.
          </p>
        </div>
        <span className="rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-bold text-amber-900">
          {factories.length} in {QUEUE_TABS.find((t) => t.id === queueTab)?.label.toLowerCase()}
        </span>
      </div>

      {/* Queue Status Tabs */}
      <div role="tablist" aria-label="Audit queue status tabs" className="flex flex-wrap gap-1.5 border-b border-[#dde5e1] pb-2">
        {QUEUE_TABS.map((t) => {
          const count = allFactories.filter((f) => f.status === t.id).length;
          const active = queueTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setQueueTab(t.id);
                setSelectedId("");
                setNotes("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  active ? "bg-emerald-900 text-emerald-100" : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {message && (
        <div
          role={message.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            message.tone === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {message.text}
        </div>
      )}

      {!selected ? (
        <Card>
          <CardContent className="py-16 text-center space-y-2">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" aria-hidden="true" />
            <h2 className="text-xl font-extrabold text-slate-900">
              {queueTab === "pending_audit" ? "Audit Queue Clear!" : "No factories in this queue"}
            </h2>
            <p className="text-sm text-slate-600">
              {queueTab === "pending_audit" ? (
                <>
                  All pending field visits have been reviewed. New visits submitted from{" "}
                  <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/agent/intake</code>{" "}
                  appear here automatically.
                </>
              ) : (
                "Select another status tab above to inspect factories."
              )}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Queue Selector Strip */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {factories.map((f) => {
              const active = f.id === selected.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(f.id);
                    setNotes("");
                  }}
                  className={`shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    active
                      ? "border-emerald-700 bg-emerald-50 shadow-xs"
                      : "border-[#dde5e1] bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-800">
                      {f.factory_code}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        f.broker_risk_score >= 0.5
                          ? "bg-rose-100 text-rose-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      Risk {f.broker_risk_score.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-900 max-w-[200px] truncate">
                    {f.registered_name}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Split Screen Layout */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* LEFT PANE: Watermarked Photos + GPS Pin */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                      {selected.factory_code}
                    </span>
                    <VerificationBadge status={selected.status} />
                  </div>
                  <span className="text-xs text-slate-500">
                    Agent: {selected.submitted_by_code || "UIX-AGT-04"}
                  </span>
                </div>
                <h2 className="text-lg font-extrabold text-slate-900">{selected.registered_name}</h2>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* GPS Pin Card */}
                <div className="rounded-xl border border-[#dde5e1] bg-[#f8fbfa] p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span>{selected.industrial_cluster}</span>
                    </div>
                    <div className="font-mono text-xs text-slate-600">
                      {selected.gps_lat?.toFixed(5)}, {selected.gps_lng?.toFixed(5)} (±
                      {selected.gps_accuracy_m}m)
                    </div>
                  </div>
                  {selected.gps_lat && selected.gps_lng && (
                    <a
                      href={`https://www.google.com/maps?q=${selected.gps_lat},${selected.gps_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Verify Map Pin
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {/* Evidence Gallery with Zoom Lightbox */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(selected.evidence ?? []).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setLightbox(ev)}
                      aria-label={`Zoom ${ev.evidence_type} evidence`}
                      className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-left cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      {ev.preview_url && (
                        <img
                          src={ev.preview_url}
                          alt={`${ev.evidence_type} watermarked evidence`}
                          className="w-full h-auto object-cover group-hover:opacity-90 transition-opacity"
                        />
                      )}
                      <span className="absolute top-2 right-2 rounded-lg bg-slate-950/75 p-1.5 text-white opacity-90 group-hover:bg-emerald-700 transition-colors">
                        <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="px-2.5 py-1.5 text-[11px] font-mono text-emerald-200 flex justify-between">
                        <span>{ev.evidence_type}</span>
                        <span className="opacity-75">{formatDhakaDate(ev.captured_at)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* RIGHT PANE: Agent vs Gemini OCR Diff & Decisions */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <h2 className="text-base font-bold text-slate-900">
                      Gemini Vision OCR &amp; Broker Risk Check
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {canCorrect && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setQuickEditOpen((v) => !v)}
                        disabled={busy !== null}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Quick Edit
                      </Button>
                    )}
                    {canDecide && (
                      <Button size="sm" variant="outline" onClick={handleRerunOcr} disabled={busy !== null}>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {busy === "ocr" ? "Running..." : "Re-run AI OCR"}
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {quickEditOpen && canCorrect && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/50 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-emerald-950">Inline Pre-Approval Correction</div>
                    <input
                      aria-label="Correct registered name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Factory registered name"
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                    />
                    <input
                      aria-label="Correct physical address"
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      placeholder="Physical address"
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setQuickEditOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy !== null}
                        onClick={() =>
                          applyInlineCorrection({
                            registered_name: editName.trim(),
                            physical_address: editAddress.trim(),
                          })
                        }
                      >
                        Save Correction
                      </Button>
                    </div>
                  </div>
                )}

                {/* Broker Risk Meter */}
                <div
                  className={`rounded-xl border p-4 space-y-2 ${
                    selected.broker_risk_score >= 0.5
                      ? "border-rose-300 bg-rose-50"
                      : "border-emerald-200 bg-emerald-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <BrokerRiskBadge score={selected.broker_risk_score} />
                    <span className="font-mono text-xs font-bold text-slate-700">{riskPct}/100</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/80 overflow-hidden border border-slate-200">
                    <div
                      className={`h-full transition-all ${
                        selected.broker_risk_score >= 0.5
                          ? "bg-rose-600"
                          : selected.broker_risk_score >= 0.25
                          ? "bg-amber-500"
                          : "bg-emerald-600"
                      }`}
                      style={{ width: `${Math.max(4, riskPct)}%` }}
                    />
                  </div>
                  <p className="text-xs font-medium text-slate-800">
                    {selected.ai_extracted_json?.summary}
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                    {reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>

                {/* Side-by-Side Diff Table */}
                <div className="rounded-xl border border-[#dde5e1] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider">
                      <tr>
                        <th className="px-3 py-2 border-b border-[#dde5e1]">Field</th>
                        <th className="px-3 py-2 border-b border-[#dde5e1]">Agent Entered</th>
                        <th className="px-3 py-2 border-b border-[#dde5e1]">Gemini OCR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf2ef]">
                      {comparisons.map((row) => {
                        const canApplyOcr =
                          canCorrect &&
                          !row.match &&
                          (row.field === "registered_name" || row.field === "physical_address") &&
                          row.ocrValue &&
                          row.ocrValue !== "—";
                        return (
                          <tr
                            key={row.field}
                            className={row.match ? "bg-white" : "bg-amber-50/90"}
                          >
                            <td className="px-3 py-2.5 font-semibold text-slate-800 align-top">
                              <div>{row.label}</div>
                              {!row.match && (
                                <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-bold text-amber-800">
                                  <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Mismatch
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 align-top">{row.agentValue}</td>
                            <td className="px-3 py-2.5 font-medium text-slate-900 align-top">
                              <div>{row.ocrValue}</div>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="text-[10px] text-slate-500">
                                  Conf: {Math.round(row.confidence * 100)}%
                                </span>
                                {canApplyOcr && (
                                  <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() =>
                                      applyInlineCorrection(
                                        row.field === "registered_name"
                                          ? { registered_name: row.ocrValue }
                                          : { physical_address: row.ocrValue }
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-800 cursor-pointer"
                                  >
                                    <Wand2 className="h-2.5 w-2.5" aria-hidden="true" />
                                    Apply OCR
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Key Floor Specs */}
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="font-bold text-slate-600 uppercase text-[10px]">Machinery Observed</div>
                    <div className="mt-1 text-slate-900">
                      {selected.machinery_observed || (
                        <span className="text-rose-700 font-semibold">None reported (Broker red flag)</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="font-bold text-slate-600 uppercase text-[10px]">Core Products &amp; MOQ</div>
                    <div className="mt-1 text-slate-900">{selected.core_products}</div>
                  </div>
                </div>

                {/* Audit Notes + One-Click Actions */}
                <div className="space-y-3 border-t border-[#edf2ef] pt-4">
                  <label htmlFor="audit-notes" className="block text-xs font-bold text-slate-700">
                    Auditor Notes (optional)
                  </label>
                  <textarea
                    id="audit-notes"
                    rows={2}
                    disabled={!canDecide}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add notes on certificate verification, signboard match, or re-visit instructions..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                  />

                  {canDecide ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => runDecision("approve")}
                        disabled={busy !== null}
                        className="flex-1 min-w-[160px]"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {busy === "approve" ? "Publishing..." : "Approve & Publish"}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => runDecision("flag_broker")}
                        disabled={busy !== null}
                      >
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        Flag as Broker
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => runDecision("reject")}
                        disabled={busy !== null}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Read-only audit view — requires <code className="font-mono">audits.decide</code> permission.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Evidence Lightbox Modal */}
      <ModalDialog
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        title={lightbox ? `Watermarked Evidence — ${lightbox.evidence_type}` : "Evidence"}
        description={lightbox ? `Captured ${formatDhakaDate(lightbox.captured_at)}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {lightbox?.preview_url && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
            <img
              src={lightbox.preview_url}
              alt={`${lightbox.evidence_type} full resolution watermarked evidence`}
              className="w-full h-auto max-h-[70vh] object-contain mx-auto"
            />
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
