"use client";

import * as React from "react";
import { Search, MapPin, Wrench, Zap, Layers, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ContactReveal } from "@/components/shared/ContactReveal";
import { VerificationBadge } from "@/components/shared/VerificationBadge";
import {
  type FactoryWithContacts,
} from "@/types/domain";

export function VendorSearchClient({
  initialFactories,
  sectors,
  clusters,
  vendorNeeds,
}: {
  initialFactories: FactoryWithContacts[];
  sectors: string[];
  clusters: string[];
  vendorNeeds: string[];
}) {
  const [query, setQuery] = React.useState("");
  const [sector, setSector] = React.useState("");
  const [cluster, setCluster] = React.useState("");
  const [vendorNeed, setVendorNeed] = React.useState("");
  const [machinery, setMachinery] = React.useState("");

  const filtered = React.useMemo(() => {
    return initialFactories.filter((f) => {
      if (sector && f.primary_sector !== sector) return false;
      if (cluster && f.industrial_cluster !== cluster) return false;
      if (vendorNeed && !f.vendor_needs.includes(vendorNeed)) return false;
      if (machinery && !(f.machinery_observed ?? "").toLowerCase().includes(machinery.toLowerCase())) {
        return false;
      }
      if (query.trim()) {
        const hay = [
          f.factory_code,
          f.registered_name,
          f.core_products,
          f.machinery_observed ?? "",
          f.raw_materials ?? "",
          f.power_roof_profile ?? "",
          f.vendor_needs.join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query.toLowerCase().trim())) return false;
      }
      return true;
    });
  }, [initialFactories, query, sector, cluster, vendorNeed, machinery]);

  function resetFilters() {
    setQuery("");
    setSector("");
    setCluster("");
    setVendorNeed("");
    setMachinery("");
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-950">B2B Industrial Buying Signals</h1>
        <p className="text-sm text-slate-600">
          Direct factory procurement contacts isolated from buyer export lines • Max 8 vendor unlocks / 30 days anti-spam cap.
        </p>
      </div>

      <search>
        <Card>
          <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2 relative">
              <label htmlFor="v-q" className="visually-hidden">Search factories</label>
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="v-q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search solar roof, dyes, Juki, HDPE..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
              />
            </div>

            <select
              aria-label="Filter by sector"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Sectors</option>
              {sectors.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>

            <select
              aria-label="Filter by industrial cluster"
              value={cluster}
              onChange={(e) => setCluster(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Clusters</option>
              {clusters.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>

            <select
              aria-label="Filter by immediate vendor need"
              value={vendorNeed}
              onChange={(e) => setVendorNeed(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Vendor Needs</option>
              {vendorNeeds.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>

            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Machinery brand keyword"
                value={machinery}
                onChange={(e) => setMachinery(e.target.value)}
                placeholder="Machinery..."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <Button variant="outline" size="sm" onClick={resetFilters} aria-label="Reset filters">
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </search>

      <div className="text-xs font-semibold text-slate-600">
        Showing <strong className="text-slate-900">{filtered.length}</strong> verified factory lead(s)
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((factory) => (
          <Card key={factory.id} className="hover:border-emerald-300 transition-colors">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      {factory.factory_code}
                    </span>
                    <Badge tone="slate">{factory.primary_sector}</Badge>
                  </div>
                  <h2 className="mt-2 text-lg font-extrabold text-slate-900">
                    {factory.registered_name}
                  </h2>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                    <span>{factory.industrial_cluster}</span>
                  </div>
                </div>
                <VerificationBadge status={factory.status} />
              </div>

              <div className="space-y-2 text-xs text-slate-700">
                <div className="flex items-start gap-2">
                  <Wrench className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Machinery:</strong>{" "}
                    {factory.machinery_observed || "Logged on visit"}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Layers className="h-3.5 w-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Raw Materials:</strong>{" "}
                    {factory.raw_materials || "N/A"}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Zap className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900">Power / Roof Profile:</strong>{" "}
                    {factory.power_roof_profile || "N/A"}
                  </span>
                </div>
              </div>

              {factory.vendor_needs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {factory.vendor_needs.map((need) => (
                    <Badge key={need} tone="amber">
                      {need}
                    </Badge>
                  ))}
                </div>
              )}

              {factory.contacts[0] && (
                <ContactReveal
                  factoryCode={factory.factory_code}
                  factoryName={factory.registered_name}
                  contact={factory.contacts[0]}
                  trackLabel="Procurement Contact (Vendor Track)"
                />
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
