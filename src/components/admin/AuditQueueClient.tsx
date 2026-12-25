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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { BrokerRiskBadge, VerificationBadge } from "@/components/shared/VerificationBadge";
import type { FactoryWithContacts } from "@/types/domain";
import { formatDhakaDateTime } from "@/lib/utils";

export function AuditQueueClient({ initialFactories }: { initialFactories: FactoryWithContacts[] }) {
  const router = useRouter();
  const [factories, setFactories] = React.useState(initialFactories);
  const [selectedId, setSelectedId] = React.useState<string>(initialFactories[0]?.id ?? "");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const selected = factories.find((f) => f.id === selectedId) ?? factories[0];

  async function runDecision(action: "approve" | "reject" | "flag_broker") {
    if (!selected) return;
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
      const json = (await res.json()) as { ok?: boolean; message?: string; factory?: FactoryWithContacts };
      if (!res.ok || !json.ok) {
        setMessage({ tone: "err", text: json.message || "Audit action failed." });
        return;
      }

      const remaining = factories.filter((f) => f.id !== selected.id);
      setFactories(remaining);
      setSelectedId(remaining[0]?.id ?? "");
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
    if (!selected) return;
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
      setFactories((prev) =>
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

  if (!selected) {
    return (
      <Card>
        <CardContent className="py-16 text-center space-y-2">
          <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-extrabold text-slate-900">Audit Queue Clear!</h1>
          <p className="text-sm text-slate-600">
            All pending field visits have been reviewed. New visits submitted from{" "}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/agent/intake</code>{" "}
            appear here automatically.
          </p>
          {message && (
            <div className="mt-4 inline-block rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900">
              {message.text}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  const comparisons = selected.ai_extracted_json?.field_comparisons ?? [];
  const reasons = selected.ai_extracted_json?.broker_risk_reasons ?? [];
  const riskPct = Math.round(selected.broker_risk_score * 100);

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
          {factories.length} pending audit
        </span>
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
                  <MapPin className="h-3.5 w-3.5 text-emerald-700" />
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
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {/* Evidence Gallery */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(selected.evidence ?? []).map((ev) => (
                <figure
                  key={ev.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900"
                >
                  {ev.preview_url && (
                    <img
                      src={ev.preview_url}
                      alt={`${ev.evidence_type} watermarked evidence`}
                      className="w-full h-auto object-cover"
                    />
                  )}
                  <figcaption className="px-2.5 py-1.5 text-[11px] font-mono text-emerald-200 flex justify-between">
                    <span>{ev.evidence_type}</span>
                    <span className="opacity-75">
                      {formatDhakaDateTime(ev.captured_at).slice(0, 12)}
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* RIGHT PANE: Agent vs Gemini OCR Diff & Decisions */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-700" />
                <h2 className="text-base font-bold text-slate-900">
                  Gemini Vision OCR & Broker Risk Check
                </h2>
              </div>
              <Button size="sm" variant="outline" onClick={handleRerunOcr} disabled={busy !== null}>
                <Sparkles className="h-3.5 w-3.5" />
                {busy === "ocr" ? "Running..." : "Re-run AI OCR"}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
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
                  {comparisons.map((row) => (
                    <tr
                      key={row.field}
                      className={row.match ? "bg-white" : "bg-amber-50/90"}
                    >
                      <td className="px-3 py-2.5 font-semibold text-slate-800 align-top">
                        <div>{row.label}</div>
                        {!row.match && (
                          <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-bold text-amber-800">
                            <AlertTriangle className="h-3 w-3" /> Mismatch
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 align-top">{row.agentValue}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 align-top">
                        {row.ocrValue}
                        <span className="block text-[10px] text-slate-500 mt-0.5">
                          Conf: {Math.round(row.confidence * 100)}%
                        </span>
                      </td>
                    </tr>
                  ))}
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
                <div className="font-bold text-slate-600 uppercase text-[10px]">Core Products & MOQ</div>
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
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add notes on certificate verification, signboard match, or re-visit instructions..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => runDecision("approve")}
                  disabled={busy !== null}
                  className="flex-1 min-w-[160px]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {busy === "approve" ? "Publishing..." : "Approve & Publish"}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => runDecision("flag_broker")}
                  disabled={busy !== null}
                >
                  <ShieldAlert className="h-4 w-4" />
                  Flag as Broker
                </Button>
                <Button
                  variant="outline"
                  onClick={() => runDecision("reject")}
                  disabled={busy !== null}
                >
                  <XCircle className="h-4 w-4" />
                  Reject
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
