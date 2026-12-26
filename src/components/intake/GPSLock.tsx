"use client";

import * as React from "react";
import {
  MapPin,
  Crosshair,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Satellite,
  RefreshCw,
  FlaskConical,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clientHaversineMeters, getFieldDB } from "@/lib/pwa/db";
import { MAX_GPS_ACCURACY_M } from "@/lib/billing/credits";

export interface GpsFix {
  lat: number;
  lng: number;
  accuracyM: number;
  capturedAt?: string;
}

export interface DuplicateMatch {
  id: string;
  factory_code: string;
  registered_name: string;
  distance_m: number;
}

function getAccuracyMeta(accuracyM: number, maxAccuracyM: number) {
  if (accuracyM <= 30) {
    return {
      label: "High Precision",
      tone: "emerald",
      barPct: 96,
      badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
      barClass: "bg-emerald-600",
    };
  }
  if (accuracyM <= maxAccuracyM) {
    return {
      label: "Acceptable Lock",
      tone: "amber",
      barPct: Math.max(30, 100 - Math.round((accuracyM / maxAccuracyM) * 65)),
      badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: "Too Weak — Blocked",
    tone: "rose",
    barPct: 16,
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
    barClass: "bg-rose-600",
  };
}

export function GPSLock({
  value,
  onChange,
  onDuplicatesChange,
  hasValidationError,
  maxAccuracyM = MAX_GPS_ACCURACY_M,
  duplicateRadiusM = 50,
  excludeFactoryId,
}: {
  value: GpsFix | null;
  onChange: (fix: GpsFix) => void;
  onDuplicatesChange: (dups: DuplicateMatch[]) => void;
  hasValidationError?: boolean;
  maxAccuracyM?: number;
  duplicateRadiusM?: number;
  excludeFactoryId?: string;
}) {
  const [locking, setLocking] = React.useState(false);
  const [checkingDup, setCheckingDup] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [duplicates, setDuplicates] = React.useState<DuplicateMatch[]>([]);
  const [dupChecked, setDupChecked] = React.useState(false);
  const [checkedOffline, setCheckedOffline] = React.useState(false);
  const [qaOpen, setQaOpen] = React.useState(false);

  async function runOfflineDuplicateFallback(lat: number, lng: number) {
    try {
      const cached = await getFieldDB().cachedClusterFactories.toArray();
      if (cached.length === 0) {
        setDupChecked(false);
        setCheckedOffline(false);
        return;
      }
      const dups: DuplicateMatch[] = cached
        .filter((f) => f.id !== excludeFactoryId)
        .map((f) => ({
          id: f.id,
          factory_code: f.factory_code,
          registered_name: f.registered_name,
          distance_m: clientHaversineMeters(lat, lng, f.gps_lat, f.gps_lng),
        }))
        .filter((d) => d.distance_m <= duplicateRadiusM)
        .sort((a, b) => a.distance_m - b.distance_m);
      setDuplicates(dups);
      setDupChecked(true);
      setCheckedOffline(true);
      onDuplicatesChange(dups);
    } catch {
      setDupChecked(false);
      setCheckedOffline(false);
    }
  }

  async function runDuplicateCheck(lat: number, lng: number) {
    setCheckingDup(true);
    setCheckedOffline(false);
    try {
      if (!navigator.onLine) {
        await runOfflineDuplicateFallback(lat, lng);
        return;
      }
      const res = await fetch("/api/agent/check-duplicate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat, lng, radiusM: duplicateRadiusM }),
      });
      if (!res.ok) {
        await runOfflineDuplicateFallback(lat, lng);
        return;
      }
      const json = (await res.json()) as { duplicates?: DuplicateMatch[] };
      const dups = (json.duplicates ?? []).filter((d) => d.id !== excludeFactoryId);
      setDuplicates(dups);
      setDupChecked(true);
      onDuplicatesChange(dups);
    } catch {
      await runOfflineDuplicateFallback(lat, lng);
    } finally {
      setCheckingDup(false);
    }
  }

  function handleLockGps() {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Device geolocation is unavailable. Open the QA GPS Simulator below if testing on desktop.");
      setQaOpen(true);
      return;
    }
    setLocking(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const fix: GpsFix = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyM: Math.round(pos.coords.accuracy),
          capturedAt: new Date().toISOString(),
        };
        onChange(fix);
        await runDuplicateCheck(fix.lat, fix.lng);
        setLocking(false);
      },
      (err) => {
        setError(
          `GPS lock failed (${err.message}). Move outdoors away from concrete roofs, or use the QA simulator below for desktop review.`
        );
        setQaOpen(true);
        setLocking(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  async function handleSimulatePin(lat: number, lng: number, accuracyM: number) {
    setError(null);
    const fix: GpsFix = { lat, lng, accuracyM, capturedAt: new Date().toISOString() };
    onChange(fix);
    await runDuplicateCheck(lat, lng);
  }

  const accMeta = value ? getAccuracyMeta(value.accuracyM, maxAccuracyM) : null;
  const accuracyOk = value && value.accuracyM <= maxAccuracyM;
  const osmEmbedUrl = value
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(value.lng - 0.004).toFixed(5)},${(value.lat - 0.0025).toFixed(5)},${(value.lng + 0.004).toFixed(5)},${(value.lat + 0.0025).toFixed(5)}&layer=mapnik&marker=${value.lat},${value.lng}`
    : null;

  return (
    <div
      className={`rounded-2xl border overflow-hidden transition-colors ${
        hasValidationError && !accuracyOk
          ? "border-rose-400 bg-rose-50/40"
          : duplicates.length > 0
          ? "border-rose-300 bg-white"
          : accuracyOk
          ? "border-emerald-300 bg-white"
          : "border-[#d6dfda] bg-[#f8fbf9]"
      }`}
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6ede9] bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              duplicates.length > 0
                ? "bg-rose-100 text-rose-700"
                : accuracyOk
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <Satellite className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-slate-900 leading-tight">
              Geospatial Anti-Fraud Lock
            </div>
            <div className="text-[11px] text-slate-500">
              Required accuracy ≤ ±{maxAccuracyM}m • PostGIS {duplicateRadiusM}m duplicate guard
            </div>
          </div>
        </div>

        <Button size="sm" onClick={handleLockGps} disabled={locking}>
          {locking ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {locking ? "Acquiring Fix..." : value ? "Re-lock GPS" : "Acquire Live GPS"}
        </Button>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3.5">
        {!value ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center sm:text-left">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-slate-800">
                No GPS coordinates captured yet
              </div>
              <p className="text-xs text-slate-500">
                Stand near the factory main gate before locking coordinates for accurate watermark stamping.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-12">
            {/* Telemetry Readout */}
            <div className="sm:col-span-7 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Latitude / Longitude
                  </div>
                  <div className="mt-1 font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Horizontal Accuracy
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      ±{value.accuracyM}m
                    </span>
                    {accMeta && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${accMeta.badgeClass}`}
                      >
                        {accMeta.label}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Signal Accuracy Meter */}
              {accMeta && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] font-medium text-slate-500">
                    <span>Signal Confidence</span>
                    <span>Limit: ±{maxAccuracyM}m</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${accMeta.barClass}`}
                      style={{ width: `${accMeta.barPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Duplicate Status Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                {checkingDup ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Checking {duplicateRadiusM}m radius for duplicates...
                  </span>
                ) : duplicates.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Duplicate conflict inside {duplicateRadiusM}m radius
                  </span>
                ) : dupChecked ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {checkedOffline
                      ? `Unique gate (checked against offline cluster pack)`
                      : `Unique gate — no factories within ${duplicateRadiusM}m`}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Offline: {duplicateRadiusM}m check runs on server sync
                  </span>
                )}

                <a
                  href={`https://www.google.com/maps?q=${value.lat},${value.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Open Map
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Embedded OSM Pin Preview */}
            <div className="sm:col-span-5 overflow-hidden rounded-xl border border-[#d6dfda] bg-slate-100 h-32 sm:h-auto min-h-[120px] relative">
              {osmEmbedUrl && (
                <iframe
                  title="GPS pin preview"
                  src={osmEmbedUrl}
                  loading="lazy"
                  className="h-full w-full border-0 pointer-events-none"
                />
              )}
              <div className="absolute bottom-1.5 left-1.5 rounded bg-slate-950/75 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                OSM Live Pin
              </div>
            </div>
          </div>
        )}

        {/* Conflict Alert */}
        {duplicates.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2.5"
          >
            <ShieldAlert className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
            <div>
              <strong className="block font-bold">Submission Blocked — Existing Factory Within {duplicateRadiusM}m</strong>
              <span>
                {duplicates[0].factory_code} ({duplicates[0].registered_name}) is recorded{" "}
                <strong>{duplicates[0].distance_m}m</strong> from this pin. Walk to the exact gate of a new factory and re-lock GPS.
              </span>
            </div>
          </div>
        )}

        {value && !accuracyOk && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
            <span>
              Accuracy <strong>±{value.accuracyM}m</strong> exceeds the ±{maxAccuracyM}m verification threshold. Step outdoors into open sky and tap <strong>Re-lock GPS</strong>.
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {error}
          </div>
        )}

        {/* Discreet Collapsible Desktop / QA GPS Simulator */}
        <div className="border-t border-[#e6ede9] pt-2.5">
          <button
            type="button"
            onClick={() => setQaOpen((v) => !v)}
            aria-expanded={qaOpen}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Desktop / QA GPS Simulator</span>
            {qaOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {qaOpen && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleSimulatePin(23.9845, 90.3312, 14)}
              >
                Gazipur Unique (±14m)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleSimulatePin(23.9142, 90.2891, 22)}
              >
                Savar Industrial (±22m)
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleSimulatePin(23.9999, 90.3198, 11)}
              >
                Trigger 50m Duplicate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleSimulatePin(23.9845, 90.3312, 195)}
              >
                Test Weak GPS (±195m)
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
