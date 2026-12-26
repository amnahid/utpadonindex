"use client";

import * as React from "react";
import { Video, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { FactoryWithContacts, InspectionRequest } from "@/types/domain";
import { formatDhakaDate } from "@/lib/utils";

export function InspectionsClient({
  factories,
  initialInspections,
  preselectedFactoryId,
}: {
  factories: FactoryWithContacts[];
  initialInspections: InspectionRequest[];
  preselectedFactoryId?: string;
}) {
  const [inspections, setInspections] = React.useState(initialInspections);
  const [factoryId, setFactoryId] = React.useState(
    preselectedFactoryId || factories[0]?.id || ""
  );
  const [windowChoice, setWindowChoice] = React.useState("Next 48 Hours (10:00 AM - 2:00 PM BST)");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    const res = await fetch("/api/inspections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        factoryId,
        preferredWindow: windowChoice,
        checklistNotes: notes || "Live video walkthrough of active lines, MOQ confirmation, and cert check.",
      }),
    });
    const json = (await res.json()) as { ok?: boolean; inspection?: InspectionRequest; message?: string };
    if (res.ok && json.ok && json.inspection) {
      setInspections((prev) => [json.inspection!, ...prev]);
      setNotes("");
      setMessage("Live factory inspection booked ($199)! A local UtpadonIndex agent will be dispatched within 48 hours.");
    } else {
      setMessage(json.message || "Could not book inspection.");
    }
    setSubmitting(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">On-Demand $199 Live Factory Audit</h1>
        <p className="text-sm text-slate-600">
          Dispatch a vetted UtpadonIndex ground agent within 48 hours for a live video walkthrough, capacity check, and compliance scan.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Video className="h-4.5 w-4.5 text-emerald-700" />
              Request Live Inspection ($199)
            </h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleBook} className="space-y-4">
              <div>
                <label htmlFor="insp-fac" className="block text-xs font-bold text-slate-700 mb-1">
                  Target Verified Factory
                </label>
                <select
                  id="insp-fac"
                  value={factoryId}
                  onChange={(e) => setFactoryId(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  {factories.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.factory_code} — {f.registered_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="insp-win" className="block text-xs font-bold text-slate-700 mb-1">
                  Preferred Live Call Window
                </label>
                <select
                  id="insp-win"
                  value={windowChoice}
                  onChange={(e) => setWindowChoice(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option>Next 48 Hours (10:00 AM - 2:00 PM BST)</option>
                  <option>Next 48 Hours (2:00 PM - 6:00 PM BST)</option>
                  <option>Within 5 Business Days</option>
                </select>
              </div>
              <div>
                <label htmlFor="insp-notes" className="block text-xs font-bold text-slate-700 mb-1">
                  Audit Checklist & Questions
                </label>
                <textarea
                  id="insp-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Verify BSCI audit report date, inspect running knitting machines, confirm container stuffing bay..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {message && (
                <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                  {message}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                <ShieldCheck className="h-4 w-4" />
                {submitting ? "Booking..." : "Book Live Audit — $199 USD"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">Your Inspection Tracker</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {inspections.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No inspections booked yet.</p>
            ) : (
              inspections.map((ins) => (
                <div
                  key={ins.id}
                  className="rounded-xl border border-[#dde5e1] bg-[#f9fbfa] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-emerald-800 mr-2">
                        {ins.factory_code}
                      </span>
                      <span className="font-bold text-slate-900 text-sm">{ins.factory_name}</span>
                    </div>
                    <Badge tone={ins.status === "completed" ? "emerald" : ins.status === "assigned" ? "blue" : "amber"}>
                      <CheckCircle2 className="h-3 w-3" />
                      {ins.status}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-600">
                    {ins.industrial_cluster} • Window: <strong>{ins.preferred_window}</strong>
                  </div>
                  {ins.checklist_notes && (
                    <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-2.5">
                      {ins.checklist_notes}
                    </p>
                  )}
                  {ins.status === "completed" && ins.report_summary && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-emerald-950">Field Audit Report</strong>
                        {typeof ins.checkin_distance_m === "number" && (
                          <span className="font-mono text-[10px] font-bold text-emerald-800 bg-white border border-emerald-200 rounded px-1.5 py-0.5">
                            GPS Verified ({ins.checkin_distance_m}m from gate)
                          </span>
                        )}
                      </div>
                      <p className="text-emerald-900">{ins.report_summary}</p>
                      {ins.report_checklist && ins.report_checklist.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {ins.report_checklist.map((item) => (
                            <span
                              key={item.key}
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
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
                      {ins.report_photos && ins.report_photos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {ins.report_photos.map((photo, idx) =>
                            photo.preview_url ? (
                              <img
                                key={`${photo.storage_path}-${idx}`}
                                src={photo.preview_url}
                                alt={photo.caption || `Inspection evidence ${idx + 1}`}
                                className="h-16 w-24 rounded-lg object-cover border border-emerald-300"
                              />
                            ) : null
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span>Ref: {ins.payment_reference}</span>
                    <span>Requested {formatDhakaDate(ins.created_at)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
