"use client";

import * as React from "react";
import {
  Video,
  MapPin,
  Crosshair,
  CheckCircle2,
  Clock,
  Camera,
  ExternalLink,
  AlertTriangle,
  FlaskConical,
  Trash2,
  FileCheck2,
} from "lucide-react";
import { watermarkImageFile } from "@/lib/pwa/watermark";
import { uploadWatermarkedBlob } from "@/lib/pwa/sync";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { formatBDT, formatDhakaDateTime } from "@/lib/utils";
import type {
  InspectionChecklistItem,
  InspectionReportPhoto,
  InspectionRequest,
  InspectionStatus,
} from "@/types/domain";

const DEFAULT_CHECKLIST: InspectionChecklistItem[] = [
  { key: "machinery_active", label: "Active Machinery Lines Confirmed", result: "pass", note: "" },
  { key: "workforce_aligned", label: "Workforce Count Matches Profile", result: "pass", note: "" },
  { key: "certs_sighted", label: "Original Compliance Certificates Sighted", result: "pass", note: "" },
  { key: "fire_safety", label: "Fire & Electrical Safety Basics Observed", result: "pass", note: "" },
  { key: "direct_manufacturer", label: "Direct Manufacturer (Non-Broker) Verified", result: "pass", note: "" },
  { key: "buyer_checklist", label: "Buyer Custom Checklist Addressed", result: "pass", note: "" },
];

function toneForStatus(status: InspectionStatus): "emerald" | "blue" | "amber" | "rose" | "slate" {
  switch (status) {
    case "completed":
      return "emerald";
    case "in_progress":
    case "assigned":
      return "blue";
    case "requested":
      return "amber";
    case "cancelled":
      return "rose";
  }
}

async function generateQaInspectionPhoto(factoryName: string): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 960, 640);
  ctx.fillStyle = "#047857";
  ctx.fillRect(80, 120, 800, 90);
  ctx.fillStyle = "#ecfdf5";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`LIVE AUDIT: ${(factoryName || "FACTORY").slice(0, 28)}`, 480, 176);
  ctx.fillStyle = "#334155";
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(100 + i * 260, 260, 220, 200);
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 4;
    ctx.strokeRect(100 + i * 260, 260, 220, 200);
  }
  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85)
  );
  return new File([blob], "inspection-qa.jpg", { type: "image/jpeg" });
}

export function AgentInspectionsClient({
  initialInspections,
  agentCode,
  bonusBdt,
}: {
  initialInspections: InspectionRequest[];
  agentCode: string;
  bonusBdt: number;
}) {
  const [inspections, setInspections] = React.useState(initialInspections);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Report Builder Modal State
  const [activeReport, setActiveReport] = React.useState<InspectionRequest | null>(null);
  const [checklist, setChecklist] = React.useState<InspectionChecklistItem[]>(DEFAULT_CHECKLIST);
  const [summary, setSummary] = React.useState("");
  const [reportUrl, setReportUrl] = React.useState("");
  const [photos, setPhotos] = React.useState<InspectionReportPhoto[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [submittingReport, setSubmittingReport] = React.useState(false);

  const stats = React.useMemo(
    () => ({
      assigned: inspections.filter((i) => i.status === "assigned").length,
      inProgress: inspections.filter((i) => i.status === "in_progress").length,
      completed: inspections.filter((i) => i.status === "completed").length,
    }),
    [inspections]
  );

  async function submitCheckIn(ins: InspectionRequest, lat: number, lng: number, accuracyM: number) {
    setBusyId(ins.id);
    setToast(null);
    try {
      const res = await fetch(`/api/agent/inspections/${ins.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_in", lat, lng, accuracyM }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        inspection?: InspectionRequest;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.inspection) {
        setToast({ tone: "err", text: json.message || "Check-in failed." });
        return;
      }
      setInspections((prev) => prev.map((i) => (i.id === ins.id ? json.inspection! : i)));
      setToast({
        tone: "ok",
        text: `Checked in at ${json.inspection.factory_code}${
          typeof json.inspection.checkin_distance_m === "number"
            ? ` (${json.inspection.checkin_distance_m}m from recorded gate pin)`
            : ""
        }.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function handleLiveCheckIn(ins: InspectionRequest) {
    if (!("geolocation" in navigator)) {
      setToast({ tone: "err", text: "Geolocation unavailable — use QA Check-In on desktop." });
      return;
    }
    setBusyId(ins.id);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void submitCheckIn(
          ins,
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6)),
          Math.round(pos.coords.accuracy)
        );
      },
      (err) => {
        setBusyId(null);
        setToast({ tone: "err", text: `GPS check-in failed (${err.message}).` });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function openReportBuilder(ins: InspectionRequest) {
    setActiveReport(ins);
    setChecklist(
      ins.report_checklist && ins.report_checklist.length > 0
        ? ins.report_checklist
        : DEFAULT_CHECKLIST.map((item) => ({ ...item }))
    );
    setSummary(ins.report_summary ?? "");
    setReportUrl(ins.report_url ?? "");
    setPhotos(ins.report_photos ?? []);
  }

  async function handleAddInspectionPhoto(file: File) {
    if (!activeReport) return;
    setUploadingPhoto(true);
    try {
      const wm = await watermarkImageFile(file, {
        factoryName: activeReport.factory_name || activeReport.factory_code || "Factory",
        agentCode,
        lat: activeReport.checkin_lat ?? activeReport.factory_gps_lat ?? null,
        lng: activeReport.checkin_lng ?? activeReport.factory_gps_lng ?? null,
        accuracyM: activeReport.checkin_accuracy_m ?? 12,
        evidenceLabel: "LIVE INSPECTION",
      });
      const storagePath =
        (await uploadWatermarkedBlob(
          activeReport.factory_code || "INSP",
          "inspection_photo",
          wm.blob
        )) ?? `demo/${activeReport.factory_code || "INSP"}/inspection-${Date.now()}.jpg`;
      setPhotos((prev) => [
        ...prev,
        {
          storage_path: storagePath,
          preview_url: wm.previewDataUrl,
          caption: `Live audit photo ${prev.length + 1}`,
          captured_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleCompleteReport(e: React.FormEvent) {
    e.preventDefault();
    if (!activeReport) return;
    if (summary.trim().length < 10) {
      setToast({ tone: "err", text: "Please enter a brief inspector summary (min 10 characters)." });
      return;
    }
    setSubmittingReport(true);
    setToast(null);
    try {
      const res = await fetch(`/api/agent/inspections/${activeReport.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete",
          reportSummary: summary.trim(),
          reportChecklist: checklist,
          reportPhotos: photos,
          reportUrl: reportUrl.trim() || "",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        inspection?: InspectionRequest;
        bonusCreditedBdt?: number;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.inspection) {
        setToast({ tone: "err", text: json.message || "Could not submit inspection report." });
        return;
      }
      setInspections((prev) =>
        prev.map((i) => (i.id === activeReport.id ? json.inspection! : i))
      );
      setActiveReport(null);
      setToast({
        tone: "ok",
        text: `Inspection completed for ${json.inspection.factory_code}!${
          json.bonusCreditedBdt
            ? ` ${formatBDT(json.bonusCreditedBdt)} Live Inspection bonus added to your Earnings ledger.`
            : ""
        }`,
      });
    } finally {
      setSubmittingReport(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 flex items-center gap-2">
          <Video className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          Assigned Live Inspections
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          On-demand \$199 buyer audits dispatched to you. Check in on-site with GPS and earn{" "}
          <strong>{formatBDT(bonusBdt)}</strong> per completed structured report.
        </p>
      </div>

      {toast && (
        <div
          role={toast.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            toast.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Assigned
            </div>
            <div className="mt-1 text-2xl font-extrabold text-sky-800 tabular-nums">
              {stats.assigned}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              In Progress
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {stats.inProgress}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Completed
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
              {stats.completed}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Bonus / Inspection
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
              {formatBDT(bonusBdt)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Mission List */}
      {inspections.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-1.5">
            <Video className="h-8 w-8 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-800">No live inspections assigned yet</p>
            <p className="text-xs text-slate-500">
              When Super Admin dispatches a \$199 buyer audit in your cluster, it will appear here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {inspections.map((ins) => (
            <Card key={ins.id} className={ins.status === "assigned" ? "border-sky-300" : ""}>
              <CardContent className="p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                        {ins.factory_code}
                      </span>
                      <Badge tone={toneForStatus(ins.status)}>
                        {ins.status === "completed" && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                        {ins.status.replace("_", " ")}
                      </Badge>
                      <span className="font-mono text-xs font-bold text-emerald-800">
                        Bonus: {formatBDT(bonusBdt)}
                      </span>
                    </div>
                    <h2 className="text-base font-extrabold text-slate-950">
                      {ins.factory_name}
                    </h2>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{ins.industrial_cluster}</span>
                      <span>•</span>
                      <span>
                        Window: <strong className="text-slate-900">{ins.preferred_window}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    {ins.status === "assigned" && (
                      <>
                        <Button
                          size="sm"
                          disabled={busyId === ins.id}
                          onClick={() => handleLiveCheckIn(ins)}
                        >
                          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                          Check In (GPS)
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === ins.id}
                          onClick={() =>
                            void submitCheckIn(
                              ins,
                              ins.factory_gps_lat ?? 23.798,
                              ins.factory_gps_lng ?? 90.268,
                              12
                            )
                          }
                        >
                          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                          QA Gate Check-In
                        </Button>
                      </>
                    )}
                    {(ins.status === "in_progress" || ins.status === "completed") && (
                      <Button
                        size="sm"
                        variant={ins.status === "completed" ? "outline" : "primary"}
                        onClick={() => openReportBuilder(ins)}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {ins.status === "completed" ? "View Report" : "Complete Report"}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Details */}
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-[#edf2ef] bg-[#f8fbfa] p-3 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Buyer Request
                    </div>
                    <div className="font-bold text-slate-900">
                      {ins.buyer_company || ins.buyer_name}
                    </div>
                    {ins.checklist_notes && (
                      <p className="text-slate-700 leading-relaxed">{ins.checklist_notes}</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#edf2ef] bg-[#f8fbfa] p-3 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Factory Gate &amp; Check-In
                    </div>
                    {ins.factory_address && (
                      <div className="flex items-start gap-1.5 text-slate-700">
                        <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                        <span>{ins.factory_address}</span>
                      </div>
                    )}
                    {ins.checked_in_at && (
                      <div className="text-emerald-800 font-semibold flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Checked in {formatDhakaDateTime(ins.checked_in_at)}
                        {typeof ins.checkin_distance_m === "number" && (
                          <span>• {ins.checkin_distance_m}m from gate pin</span>
                        )}
                      </div>
                    )}
                    {ins.factory_gps_lat !== null &&
                      ins.factory_gps_lat !== undefined &&
                      ins.factory_gps_lng !== null &&
                      ins.factory_gps_lng !== undefined && (
                        <a
                          href={`https://www.google.com/maps?q=${ins.factory_gps_lat},${ins.factory_gps_lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline pt-0.5"
                        >
                          Navigate to Gate
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                  </div>
                </div>

                {ins.status === "completed" && ins.report_summary && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs space-y-1.5">
                    <div className="font-bold text-emerald-950">Submitted Report Summary</div>
                    <p className="text-emerald-900">{ins.report_summary}</p>
                    {ins.report_photos && ins.report_photos.length > 0 && (
                      <div className="text-[11px] font-semibold text-emerald-800">
                        {ins.report_photos.length} watermarked audit photo(s) attached
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Structured Inspection Report Builder Modal */}
      <ModalDialog
        open={Boolean(activeReport)}
        onClose={() => setActiveReport(null)}
        title={
          activeReport
            ? `Inspection Report — ${activeReport.factory_code} ${activeReport.factory_name}`
            : "Inspection Report"
        }
        description="Complete all 6 verification points, attach watermarked photos, and submit your field summary."
        maxWidthClass="max-w-3xl"
      >
        {activeReport && (
          <form onSubmit={handleCompleteReport} className="space-y-5">
            {/* Checklist */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                6-Point On-Site Verification Checklist
              </div>
              {checklist.map((item, idx) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-[#e0e8e4] bg-[#f9fbfa] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{item.label}</span>
                    <div className="flex gap-1">
                      {(["pass", "flag", "na"] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          disabled={activeReport.status === "completed"}
                          onClick={() =>
                            setChecklist((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, result: opt } : row))
                            )
                          }
                          className={`rounded-md px-2.5 py-1 text-[10px] font-bold uppercase cursor-pointer ${
                            item.result === opt
                              ? opt === "pass"
                                ? "bg-emerald-700 text-white"
                                : opt === "flag"
                                ? "bg-rose-600 text-white"
                                : "bg-slate-600 text-white"
                              : "bg-white border border-slate-300 text-slate-600"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    disabled={activeReport.status === "completed"}
                    value={item.note ?? ""}
                    onChange={(e) =>
                      setChecklist((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, note: e.target.value } : row))
                      )
                    }
                    placeholder="Optional observation note..."
                    className="w-full min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Watermarked Photos */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Watermarked Inspection Photos ({photos.length})
                </div>
                {activeReport.status !== "completed" && (
                  <div className="flex gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer hover:bg-emerald-100">
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{uploadingPhoto ? "Uploading..." : "Capture Photo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="visually-hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleAddInspectionPhoto(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={async () => {
                        const f = await generateQaInspectionPhoto(activeReport.factory_name || "Factory");
                        await handleAddInspectionPhoto(f);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                      Add QA Sample Photo
                    </button>
                  </div>
                )}
              </div>

              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photos.map((p, idx) => (
                    <div key={`${p.storage_path}-${idx}`} className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                      {p.preview_url && (
                        <img
                          src={p.preview_url}
                          alt={p.caption || `Inspection photo ${idx + 1}`}
                          className="w-full h-28 object-cover"
                        />
                      )}
                      {activeReport.status !== "completed" && (
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove photo"
                          className="absolute top-1.5 right-1.5 rounded-md bg-slate-950/75 p-1 text-white hover:bg-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Summary */}
            <div>
              <label htmlFor="insp-summary" className="block text-xs font-bold text-slate-700 mb-1">
                Inspector Summary &amp; Findings *
              </label>
              <textarea
                id="insp-summary"
                rows={4}
                required
                disabled={activeReport.status === "completed"}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe active production lines, certificate verification dates, MOQ/lead-time confirmation, and any red flags..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="insp-url" className="block text-xs font-bold text-slate-700 mb-1">
                Optional Walkthrough Video / External Report URL
              </label>
              <input
                id="insp-url"
                type="url"
                disabled={activeReport.status === "completed"}
                value={reportUrl}
                onChange={(e) => setReportUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            {activeReport.status !== "completed" && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>
                  Completing this inspection automatically credits a{" "}
                  <strong>{formatBDT(bonusBdt)} Live Inspection bonus</strong> to your Earnings ledger.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setActiveReport(null)}>
                Close
              </Button>
              {activeReport.status !== "completed" && (
                <Button type="submit" disabled={submittingReport}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {submittingReport ? "Submitting..." : "Complete & Submit Report"}
                </Button>
              )}
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
