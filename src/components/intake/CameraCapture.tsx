"use client";

import * as React from "react";
import { Camera, CheckCircle2, Trash2 } from "lucide-react";
import { watermarkImageFile } from "@/lib/pwa/watermark";
import type { DraftPhoto, DraftPhotoType } from "@/lib/pwa/db";

const SLOT_META: Array<{ type: DraftPhotoType; label: string; hint: string; required?: boolean }> = [
  { type: "gate_photo", label: "Main Gate Signboard", hint: "Full factory name clearly visible", required: true },
  { type: "floor_photo", label: "Production Floor", hint: "Active machines & operators", required: true },
  { type: "visiting_card", label: "Visiting Card (OCR)", hint: "Flat angle for Gemini OCR", required: true },
  { type: "certificate", label: "Compliance Certificate", hint: "OEKO-TEX, BSCI, GOTS, ISO, LWG" },
];

export function CameraCapture({
  factoryName,
  agentCode,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  photos,
  onChange,
}: {
  factoryName: string;
  agentCode: string;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  photos: Array<DraftPhoto & { previewUrl?: string }>;
  onChange: (next: Array<DraftPhoto & { previewUrl?: string }>) => void;
}) {
  const [processingType, setProcessingType] = React.useState<DraftPhotoType | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleFileSelect(type: DraftPhotoType, label: string, file: File | undefined) {
    if (!file) return;
    setProcessingType(type);
    setError(null);
    try {
      const result = await watermarkImageFile(file, {
        factoryName: factoryName || "Field Visit Draft",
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

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
        <strong>Auto-Watermark Pipeline:</strong> Every captured photo is resized to max 1200px (JPEG 0.72) on-device and stamped with GPS coordinates, agent ID, and Asia/Dhaka timestamp before saving to IndexedDB.
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {SLOT_META.map((slot) => {
          const existing = photos.find((p) => p.evidence_type === slot.type);
          const inputId = `capture-${slot.type}`;
          return (
            <div
              key={slot.type}
              className="rounded-2xl border border-[#dde5e1] bg-white p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {slot.label} {slot.required && <span className="text-rose-600">*</span>}
                  </div>
                  <div className="text-[11px] text-slate-500">{slot.hint}</div>
                </div>
                {existing && <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0" />}
              </div>

              {existing?.previewUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-slate-200">
                  <img
                    src={existing.previewUrl}
                    alt={`${slot.label} watermarked evidence`}
                    className="w-full h-36 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(slot.type)}
                    aria-label={`Remove ${slot.label}`}
                    className="absolute top-2 right-2 rounded-lg bg-slate-950/75 p-1.5 text-white hover:bg-rose-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="px-2 py-1 text-[10px] font-mono bg-slate-900 text-emerald-300 truncate">
                    {Math.round(existing.sizeBytes / 1024)} KB • Watermarked JPEG
                  </div>
                </div>
              ) : (
                <label
                  htmlFor={inputId}
                  className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 px-3 py-4 text-center text-xs font-semibold text-emerald-900 hover:bg-emerald-50 cursor-pointer transition-colors"
                >
                  <Camera className="h-6 w-6 text-emerald-700" aria-hidden="true" />
                  <span>{processingType === slot.type ? "Watermarking..." : "Tap to Capture Live Photo"}</span>
                  <input
                    id={inputId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="visually-hidden"
                    onChange={(e) => handleFileSelect(slot.type, slot.label, e.target.files?.[0])}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
