"use client";

import * as React from "react";
import { MapPin, Crosshair, AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MAX_GPS_ACCURACY_M } from "@/lib/billing/credits";

export interface GpsFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

interface DuplicateMatch {
  id: string;
  factory_code: string;
  registered_name: string;
  distance_m: number;
}

export function GPSLock({
  value,
  onChange,
  onDuplicatesChange,
}: {
  value: GpsFix | null;
  onChange: (fix: GpsFix) => void;
  onDuplicatesChange: (dups: DuplicateMatch[]) => void;
}) {
  const [locking, setLocking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [duplicates, setDuplicates] = React.useState<DuplicateMatch[]>([]);

  async function runDuplicateCheck(lat: number, lng: number) {
    try {
      const res = await fetch("/api/agent/check-duplicate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat, lng, radiusM: 50 }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { duplicates?: DuplicateMatch[] };
      const dups = json.duplicates ?? [];
      setDuplicates(dups);
      onDuplicatesChange(dups);
    } catch {
      // Offline mode: duplicate check runs on server sync later
    }
  }

  function handleLockGps() {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Browser geolocation unavailable. Use the cluster GPS simulator below for desktop testing.");
      return;
    }
    setLocking(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const fix: GpsFix = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyM: Math.round(pos.coords.accuracy),
        };
        onChange(fix);
        await runDuplicateCheck(fix.lat, fix.lng);
        setLocking(false);
      },
      (err) => {
        setError(`GPS lock failed (${err.message}). You can retry outdoors or simulate a Gazipur gate pin for testing.`);
        setLocking(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  async function handleSimulatePin(lat: number, lng: number, accuracyM: number) {
    setError(null);
    const fix = { lat, lng, accuracyM };
    onChange(fix);
    await runDuplicateCheck(lat, lng);
  }

  const accuracyOk = value && value.accuracyM <= MAX_GPS_ACCURACY_M;

  return (
    <div className="rounded-2xl border border-[#dde5e1] bg-[#f8fbfa] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4.5 w-4.5 text-emerald-700" aria-hidden="true" />
          <span className="text-sm font-bold text-slate-900">Geospatial Anti-Fraud Lock</span>
        </div>
        <span className="text-[11px] font-medium text-slate-500">
          Max accuracy: ±{MAX_GPS_ACCURACY_M}m • 50m duplicate guard
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={handleLockGps} disabled={locking}>
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          {locking ? "Locking GPS..." : "Capture Live GPS"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => handleSimulatePin(23.9845, 90.3312, 14)}
        >
          Test Gazipur Gate (±14m)
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => handleSimulatePin(23.9999, 90.3198, 11)}
        >
          Test 50m Duplicate Alert
        </Button>
      </div>

      {value && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-mono ${
            accuracyOk
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>
            {value.lat.toFixed(5)}, {value.lng.toFixed(5)} (±{value.accuracyM}m)
          </span>
          {accuracyOk ? (
            <span className="inline-flex items-center gap-1 font-sans font-bold">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Lock Valid
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-sans font-bold">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Too Weak (&gt;{MAX_GPS_ACCURACY_M}m)
            </span>
          )}
        </div>
      )}

      {duplicates.length > 0 && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
          <div>
            <strong>Duplicate factory detected within 50m:</strong>{" "}
            {duplicates[0].factory_code} — {duplicates[0].registered_name} ({duplicates[0].distance_m}m away).
            Move to a unique factory gate before submitting.
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          {error}
        </div>
      )}
    </div>
  );
}
