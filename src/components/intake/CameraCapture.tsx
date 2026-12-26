"use client";

import * as React from "react";
import {
  Camera,
  CheckCircle2,
  Trash2,
  Maximize2,
  ShieldCheck,
  RefreshCw,
  FlaskConical,
  HardDrive,
  Sparkles,
} from "lucide-react";
import { watermarkImageFile, formatDhakaTimestamp } from "@/lib/pwa/watermark";
import type { DraftPhoto, DraftPhotoType } from "@/lib/pwa/db";
import type { OcrCardSuggestion } from "@/types/domain";
import { ModalDialog } from "@/components/ui/ModalDialog";

const SLOT_META: Array<{
  type: DraftPhotoType;
  label: string;
  hint: string;
  exampleNote: string;
  required?: boolean;
}> = [
  {
    type: "gate_photo",
    label: "Main Gate Signboard",
    hint: "Capture full factory signboard & gate entrance from outside",
    exampleNote: "Include permanent signboard lettering & security gate",
    required: true,
  },
  {
    type: "floor_photo",
    label: "Production Floor",
    hint: "Wide shot of active machinery lines & floor operations",
    exampleNote: "Confirms asset-owning plant (not buying house office)",
    required: true,
  },
  {
    type: "visiting_card",
    label: "Visiting Card (OCR)",
    hint: "Flat, glare-free photo for Gemini Vision OCR extraction",
    exampleNote: "Name, designation, phone & factory address must be sharp",
    required: true,
  },
  {
    type: "certificate",
    label: "Compliance Certificate",
    hint: "OEKO-TEX, BSCI, GOTS, ISO, LWG or fire safety license",
    exampleNote: "Optional — speeds up Admin verification & buyer ranking",
  },
];

async function generateSamplePhotoFile(
  slot: (typeof SLOT_META)[number],
  factoryName: string
): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 960, 640);
  grad.addColorStop(0, "#1e293b");
  grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 640);

  // Clean architectural illustration per evidence type
  if (slot.type === "gate_photo") {
    ctx.fillStyle = "#334155";
    ctx.fillRect(140, 140, 680, 320);
    ctx.fillStyle = "#065f46";
    ctx.fillRect(200, 175, 560, 90);
    ctx.fillStyle = "#ecfdf5";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText((factoryName || "VERIFIED FACTORY LTD.").slice(0, 32), 480, 230, 520);
    ctx.fillStyle = "#475569";
    ctx.fillRect(360, 300, 240, 160);
  } else if (slot.type === "floor_photo") {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(90 + i * 205, 250, 165, 130);
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 3;
      ctx.strokeRect(90 + i * 205, 250, 165, 130);
    }
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText("PRODUCTION LINE — ACTIVE FLOOR EVIDENCE", 480, 180);
  } else if (slot.type === "visiting_card") {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(180, 150, 600, 330);
    ctx.fillStyle = "#047857";
    ctx.fillRect(180, 150, 22, 330);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText((factoryName || "Factory Name Ltd.").slice(0, 28), 235, 230);
    ctx.fillStyle = "#475569";
    ctx.font = "18px monospace";
    ctx.fillText("Commercial & Procurement Desk", 235, 285);
    ctx.fillText("Dhaka Industrial Belt, Bangladesh", 235, 325);
    ctx.fillText("OCR SAMPLE CAPTURE — QA MODE", 235, 385);
  } else {
    ctx.fillStyle = "#fffbeb";
    ctx.fillRect(220, 100, 520, 420);
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 6;
    ctx.strokeRect(220, 100, 520, 420);
    ctx.fillStyle = "#78350f";
    ctx.font = "bold 26px serif";
    ctx.textAlign = "center";
    ctx.fillText("CERTIFICATE OF COMPLIANCE", 480, 185);
    ctx.fillStyle = "#1f2937";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText((factoryName || "Factory Name Ltd.").slice(0, 28), 480, 270);
    ctx.fillStyle = "#92400e";
    ctx.font = "18px monospace";
    ctx.fillText("OEKO-TEX • BSCI • ISO 9001:2015", 480, 340);
  }

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85)
  );
  return new File([blob], `${slot.type}-qa.jpg`, { type: "image/jpeg" });
}

export function CameraCapture({
  factoryName,
  agentCode,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  photos,
  onChange,
  onOcrSuggestion,
}: {
  factoryName: string;
  agentCode: string;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  photos: Array<DraftPhoto & { previewUrl?: string }>;
  onChange: (next: Array<DraftPhoto & { previewUrl?: string }>) => void;
  onOcrSuggestion?: (suggestion: OcrCardSuggestion) => void;
}) {
  const [processingType, setProcessingType] = React.useState<DraftPhotoType | null>(null);
  const [ocrBusyType, setOcrBusyType] = React.useState<DraftPhotoType | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [previewItem, setPreviewItem] = React.useState<(DraftPhoto & { previewUrl?: string; label: string }) | null>(null);

  async function handleExtractOcr(photo: DraftPhoto & { previewUrl?: string }) {
    if (!onOcrSuggestion || (photo.evidence_type !== "visiting_card" && photo.evidence_type !== "gate_photo")) {
      return;
    }
    setOcrBusyType(photo.evidence_type);
    setError(null);
    try {
      let dataUrl = photo.previewUrl;
      if (!dataUrl) {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read photo."));
          reader.readAsDataURL(photo.blob);
        });
      }
      const res = await fetch("/api/agent/ocr-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: photo.mimeType || "image/jpeg",
          photoType: photo.evidence_type,
          factoryNameHint: factoryName,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        suggestion?: OcrCardSuggestion;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.suggestion) {
        setError(json.message || "AI OCR extraction failed.");
        return;
      }
      onOcrSuggestion(json.suggestion);
    } catch {
      setError("Network error running AI OCR extraction.");
    } finally {
      setOcrBusyType(null);
    }
  }

  const totalBytes = photos.reduce((sum, p) => sum + p.sizeBytes, 0);
  const requiredDone = SLOT_META.filter(
    (s) => s.required && photos.some((p) => p.evidence_type === s.type)
  ).length;

  async function processCapture(type: DraftPhotoType, label: string, file: File) {
    setProcessingType(type);
    setError(null);
    try {
      const result = await watermarkImageFile(file, {
        factoryName: factoryName || "Unnamed Factory",
        agentCode,
        lat: gpsLat,
        lng: gpsLng,
        accuracyM: gpsAccuracyM,
        evidenceLabel: label,
      });

      const nextPhoto: DraftPhoto & { previewUrl?: string } = {
        evidence_type: type,
        blob: result.blob,
        mimeType: "image/jpeg",
        sizeBytes: result.blob.size,
        capturedAt: new Date().toISOString(),
        watermarkText: result.watermarkText,
        previewUrl: result.previewDataUrl,
      };

      const filtered = photos.filter((p) => p.evidence_type !== type);
      onChange([...filtered, nextPhoto]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to watermark image.");
    } finally {
      setProcessingType(null);
    }
  }

  function removePhoto(type: DraftPhotoType) {
    onChange(photos.filter((p) => p.evidence_type !== type));
  }

  const stampPreviewLine1 = `UTPADONINDEX VERIFIED  |  ${(factoryName || "FACTORY NAME").toUpperCase().slice(0, 24)}`;
  const stampPreviewLine2 = `${
    gpsLat !== null && gpsLng !== null
      ? `${gpsLat.toFixed(5)}, ${gpsLng.toFixed(5)} (±${Math.round(gpsAccuracyM ?? 0)}m)`
      : "GPS PENDING"
  }  |  ${agentCode}  |  ${formatDhakaTimestamp()}`;

  return (
    <div className="space-y-4">
      {/* Live Watermark Stamp Preview */}
      <div className="rounded-2xl border border-emerald-900/20 bg-[#061a14] p-3.5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Tamper-Evident Watermark Stamp Preview
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-100/80">
            <HardDrive className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            {requiredDone}/3 required • {(totalBytes / 1024).toFixed(0)} KB total
          </span>
        </div>
        <div className="rounded-lg border-t-2 border-emerald-400 bg-black/40 px-3 py-2 font-mono text-[10px] sm:text-[11px] leading-relaxed">
          <div className="font-bold text-emerald-300 truncate">{stampPreviewLine1}</div>
          <div className="text-emerald-50/90 truncate">{stampPreviewLine2}</div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Evidence Studio 2x2 Grid */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        {SLOT_META.map((slot) => {
          const existing = photos.find((p) => p.evidence_type === slot.type);
          const inputId = `capture-${slot.type}`;
          const isBusy = processingType === slot.type;

          return (
            <div
              key={slot.type}
              className={`flex flex-col rounded-2xl border overflow-hidden transition-colors ${
                existing
                  ? "border-emerald-300 bg-white shadow-xs"
                  : "border-[#d6dfda] bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2 px-3.5 py-3 border-b border-[#edf2ef]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900 truncate">
                      {slot.label}
                    </span>
                    {slot.required ? (
                      <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700 border border-rose-200">
                        Required
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                        Optional
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">{slot.hint}</p>
                </div>
                {existing && (
                  <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                )}
              </div>

              <div className="p-3 flex-1 flex flex-col">
                {existing?.previewUrl ? (
                  <div className="space-y-2.5">
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 group">
                      <img
                        src={existing.previewUrl}
                        alt={`${slot.label} watermarked evidence`}
                        className="w-full h-40 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewItem({ ...existing, label: slot.label })}
                        aria-label={`Inspect ${slot.label} full screen`}
                        className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-700 cursor-pointer transition-colors"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => removePhoto(slot.type)}
                        aria-label={`Remove ${slot.label}`}
                        className="absolute top-2 right-2 rounded-lg bg-slate-950/75 p-1.5 text-white hover:bg-rose-700 cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-emerald-800">
                        {Math.round(existing.sizeBytes / 1024)} KB • JPEG 0.72
                      </span>
                      <label
                        htmlFor={inputId}
                        className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-emerald-800 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Retake</span>
                        <input
                          id={inputId}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="visually-hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void processCapture(slot.type, slot.label, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                    {onOcrSuggestion &&
                      (slot.type === "visiting_card" || slot.type === "gate_photo") && (
                        <button
                          type="button"
                          disabled={ocrBusyType === slot.type}
                          onClick={() => void handleExtractOcr(existing)}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles
                            className={`h-3.5 w-3.5 ${ocrBusyType === slot.type ? "animate-spin" : ""}`}
                            aria-hidden="true"
                          />
                          <span>
                            {ocrBusyType === slot.type
                              ? "Reading photo..."
                              : "Auto-Fill from Photo (AI OCR)"}
                          </span>
                        </button>
                      )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 flex-1">
                    <label
                      htmlFor={inputId}
                      className="flex min-h-[126px] flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-300/90 bg-emerald-50/40 px-3 py-4 text-center hover:bg-emerald-50 hover:border-emerald-500 cursor-pointer transition-colors"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-emerald-700 shadow-xs border border-emerald-200">
                        {isBusy ? (
                          <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Camera className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="text-xs font-bold text-emerald-950">
                        {isBusy ? "Stamping Watermark..." : "Capture Live Photo"}
                      </span>
                      <span className="text-[10px] text-slate-500 max-w-[200px]">
                        {slot.exampleNote}
                      </span>
                      <input
                        id={inputId}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="visually-hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void processCapture(slot.type, slot.label, f);
                          e.target.value = "";
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        const f = await generateSamplePhotoFile(slot, factoryName);
                        await processCapture(slot.type, slot.label, f);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                    >
                      <FlaskConical className="h-3 w-3" aria-hidden="true" />
                      <span>Generate Sample Watermarked Capture (QA)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Screen Watermark Lightbox */}
      <ModalDialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem ? `${previewItem.label} — Watermark Audit` : "Evidence Preview"}
        description="Verify signboard legibility, GPS stamp, and Asia/Dhaka timestamp before submitting."
        maxWidthClass="max-w-3xl"
      >
        {previewItem?.previewUrl && (
          <div className="space-y-3">
            <img
              src={previewItem.previewUrl}
              alt={`${previewItem.label} full watermarked evidence`}
              className="w-full rounded-xl border border-slate-200"
            />
            <div className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300 break-all">
              {previewItem.watermarkText}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
