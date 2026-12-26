"use client";

import * as React from "react";
import Link from "next/link";
import {
  Radar,
  Crosshair,
  Download,
  ExternalLink,
  RotateCcw,
  CheckCircle2,
  MapPin,
  FlaskConical,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatDhakaDate } from "@/lib/utils";
import type { GroupedTaxonomies, NearbyFactoryItem, VerificationStatus } from "@/types/domain";

function statusTone(s: VerificationStatus): "emerald" | "blue" | "amber" | "rose" | "slate" {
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

export function RadarClient({
  clusters,
  initialFactories,
  taxonomies,
  defaultCluster,
}: {
  clusters: string[];
  initialFactories: NearbyFactoryItem[];
  taxonomies: GroupedTaxonomies;
  defaultCluster: string;
}) {
  const [factories, setFactories] = React.useState<NearbyFactoryItem[]>(initialFactories);
  const [radiusM, setRadiusM] = React.useState(2000);
  const [cluster, setCluster] = React.useState(defaultCluster);
  const [refreshOnly, setRefreshOnly] = React.useState(false);
  const [pin, setPin] = React.useState<{ lat: number; lng: number } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [caching, setCaching] = React.useState(false);
  const [qaOpen, setQaOpen] = React.useState(false);
  const [cachedCount, setCachedCount] = React.useState<number | null>(null);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  React.useEffect(() => {
    void getFieldDB()
      .cachedClusterFactories.count()
      .then((c) => setCachedCount(c))
      .catch(() => {});
  }, []);

  async function queryRadar(opts: {
    lat?: number;
    lng?: number;
    radiusM?: number;
    cluster?: string;
    refreshOnly?: boolean;
  }) {
    setLoading(true);
    setToast(null);
    try {
      const res = await fetch("/api/agent/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: opts.lat,
          lng: opts.lng,
          radiusM: opts.radiusM ?? radiusM,
          cluster: opts.cluster || undefined,
          refreshOnly: opts.refreshOnly ?? refreshOnly,
          limit: 50,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        factories?: NearbyFactoryItem[];
        message?: string;
      };
      if (!res.ok || !json.ok || !json.factories) {
        setToast({ tone: "err", text: json.message || "Could not load nearby factories." });
        return;
      }
      setFactories(json.factories);
    } catch {
      // Fallback to offline cached cluster pack
      try {
        const offline = await getFieldDB().cachedClusterFactories.toArray();
        const mapped: NearbyFactoryItem[] = offline
          .filter((c) => !opts.cluster || c.industrial_cluster === opts.cluster)
          .map((c) => ({
            id: c.id,
            factory_code: c.factory_code,
            registered_name: c.registered_name,
            primary_sector: c.primary_sector,
            industrial_cluster: c.industrial_cluster,
            physical_address: null,
            status: c.status,
            gps_lat: c.gps_lat,
            gps_lng: c.gps_lng,
            last_verified_at: c.last_verified_at,
            next_refresh_due_at: c.next_refresh_due_at,
            distance_m: null,
            needs_refresh_flag:
              c.status === "needs_refresh" || new Date(c.next_refresh_due_at).getTime() <= Date.now(),
          }));
        setFactories(mapped);
        setToast({ tone: "ok", text: "Offline — showing cached cluster pack from IndexedDB." });
      } catch {
        setToast({ tone: "err", text: "Offline and no cluster pack cached yet." });
      }
    } finally {
      setLoading(false);
    }
  }

  function handleUseLiveGps() {
    if (!("geolocation" in navigator)) {
      setToast({ tone: "err", text: "Geolocation unavailable — use the QA simulator below." });
      setQaOpen(true);
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextPin = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setPin(nextPin);
        setCluster("");
        void queryRadar({ lat: nextPin.lat, lng: nextPin.lng, radiusM, cluster: "", refreshOnly });
      },
      (err) => {
        setLoading(false);
        setToast({ tone: "err", text: `GPS failed (${err.message}). Try the QA simulator.` });
        setQaOpen(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSimulateGps(lat: number, lng: number, label: string) {
    setPin({ lat, lng });
    setCluster("");
    await queryRadar({ lat, lng, radiusM, cluster: "", refreshOnly });
    setToast({ tone: "ok", text: `Centered radar on ${label} (${lat.toFixed(4)}, ${lng.toFixed(4)}).` });
  }

  async function handleDownloadOfflinePack() {
    setCaching(true);
    setToast(null);
    try {
      const db = getFieldDB();
      const now = new Date().toISOString();
      const validRows = factories
        .filter((f) => typeof f.gps_lat === "number" && typeof f.gps_lng === "number")
        .map((f) => ({
          id: f.id,
          factory_code: f.factory_code,
          registered_name: f.registered_name,
          industrial_cluster: f.industrial_cluster,
          primary_sector: f.primary_sector,
          status: f.status,
          gps_lat: f.gps_lat!,
          gps_lng: f.gps_lng!,
          last_verified_at: f.last_verified_at,
          next_refresh_due_at: f.next_refresh_due_at,
          cached_at: now,
        }));

      await db.cachedClusterFactories.bulkPut(validRows);
      await db.cachedTaxonomies.put({
        id: "default",
        data: taxonomies,
        cached_at: now,
      });
      const total = await db.cachedClusterFactories.count();
      setCachedCount(total);
      setToast({
        tone: "ok",
        text: `Downloaded Offline Cluster Pack (${validRows.length} pins cached, ${total} total on device) + approved taxonomies.`,
      });
    } catch {
      setToast({ tone: "err", text: "Could not cache cluster pack in IndexedDB." });
    } finally {
      setCaching(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 flex items-center gap-2">
            <Radar className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            Nearby Factory &amp; Re-Verification Radar
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Check mapped gates before walking in to avoid duplicates, spot overdue 60-day refreshes, and cache pins for offline use.
          </p>
        </div>

        <Button size="sm" variant="outline" onClick={handleDownloadOfflinePack} disabled={caching}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {caching ? "Caching..." : "Download Offline Cluster Pack"}
        </Button>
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

      {/* Controls Card */}
      <Card>
        <CardContent className="p-4 space-y-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" onClick={handleUseLiveGps} disabled={loading}>
              {loading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Use Live GPS
            </Button>

            <select
              aria-label="Filter by industrial cluster"
              value={cluster}
              onChange={(e) => {
                const next = e.target.value;
                setCluster(next);
                setPin(null);
                void queryRadar({ cluster: next, refreshOnly });
              }}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
            >
              <option value="">All Clusters</option>
              {clusters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="flex rounded-lg border border-slate-300 bg-white overflow-hidden">
              {[500, 2000, 5000].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRadiusM(r);
                    if (pin) void queryRadar({ lat: pin.lat, lng: pin.lng, radiusM: r, refreshOnly });
                  }}
                  className={`px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                    radiusM === r
                      ? "bg-emerald-700 text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !refreshOnly;
                setRefreshOnly(next);
                void queryRadar({
                  lat: pin?.lat,
                  lng: pin?.lng,
                  radiusM,
                  cluster: cluster || undefined,
                  refreshOnly: next,
                });
              }}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                refreshOnly
                  ? "border-amber-600 bg-amber-600 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Needs Re-Verification Only
            </button>

            {cachedCount !== null && (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {cachedCount} pins cached offline
              </span>
            )}
          </div>

          <div className="border-t border-[#edf2ef] pt-2.5">
            <button
              type="button"
              onClick={() => setQaOpen((v) => !v)}
              aria-expanded={qaOpen}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Desktop / QA Location Simulator</span>
              {qaOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {qaOpen && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSimulateGps(23.9845, 90.3312, "Gazipur Konabari")}
                >
                  Gazipur Konabari
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSimulateGps(23.9142, 90.2891, "Savar / Ashulia")}
                >
                  Savar / Ashulia
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSimulateGps(23.6238, 90.5, "Narayanganj")}
                >
                  Narayanganj
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {factories.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-500">
            No factories found in this radius or filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {factories.map((f) => (
            <Card key={f.id} className={f.needs_refresh_flag ? "border-amber-300" : ""}>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                        {f.factory_code}
                      </span>
                      <Badge tone={statusTone(f.status)}>{f.status.replace("_", " ")}</Badge>
                      {f.needs_refresh_flag && <Badge tone="amber">Refresh Due</Badge>}
                    </div>
                    <h2 className="mt-1 text-sm font-extrabold text-slate-950 truncate">
                      {f.registered_name}
                    </h2>
                    <p className="text-xs text-slate-600 truncate">
                      {f.primary_sector} • {f.industrial_cluster}
                    </p>
                  </div>
                  {typeof f.distance_m === "number" && (
                    <span className="font-mono text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 shrink-0">
                      {f.distance_m >= 1000
                        ? `${(f.distance_m / 1000).toFixed(1)} km`
                        : `${f.distance_m} m`}
                    </span>
                  )}
                </div>

                {f.physical_address && (
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{f.physical_address}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#edf2ef] text-[11px]">
                  <span className="text-slate-500">
                    Last verified {formatDhakaDate(f.last_verified_at)}
                  </span>
                  <div className="flex items-center gap-2">
                    {f.gps_lat !== null && f.gps_lng !== null && (
                      <a
                        href={`https://www.google.com/maps?q=${f.gps_lat},${f.gps_lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        Directions
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                    {f.needs_refresh_flag && (
                      <Link
                        href={`/agent/intake?reviseId=${f.id}&mode=refresh`}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white hover:bg-amber-700"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Re-Verify On-Site
                      </Link>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
