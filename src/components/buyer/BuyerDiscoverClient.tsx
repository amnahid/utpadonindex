"use client";

import * as React from "react";
import Link from "next/link";
import { Search, MapPin, Globe2, PackageCheck, RotateCcw, Sparkles, Video } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ContactReveal } from "@/components/shared/ContactReveal";
import { BrokerRiskBadge } from "@/components/shared/VerificationBadge";
import {
  EXPORT_MARKETS,
  type FactoryWithContacts,
} from "@/types/domain";

export function BuyerDiscoverClient({
  initialFactories,
  sectors,
  certifications,
}: {
  initialFactories: FactoryWithContacts[];
  sectors: string[];
  certifications: string[];
}) {
  const [query, setQuery] = React.useState("");
  const [sector, setSector] = React.useState("");
  const [cert, setCert] = React.useState("");
  const [market, setMarket] = React.useState("");

  const filtered = React.useMemo(() => {
    return initialFactories.filter((f) => {
      if (sector && f.primary_sector !== sector) return false;
      if (cert && !f.certifications.includes(cert)) return false;
      if (market && !f.export_markets.includes(market)) return false;
      if (query.trim()) {
        const hay = [
          f.factory_code,
          f.registered_name,
          f.core_products,
          f.primary_sector,
          f.industrial_cluster,
          f.certifications.join(" "),
          f.moq_lead_time ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query.toLowerCase().trim())) return false;
      }
      return true;
    });
  }, [initialFactories, query, sector, cert, market]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Verified Direct Exporters</h1>
          <p className="text-sm text-slate-600">
            Zero buying houses or trading brokers • Isolated commercial export lines with verified MOQs & compliance certs.
          </p>
        </div>
        <Link
          href="/buyer/rfq-match"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 shadow-xs"
        >
          <Sparkles className="h-4 w-4" />
          Try AI Tech-Pack / RFQ Matcher
        </Link>
      </div>

      <search>
        <Card>
          <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2 relative">
              <label htmlFor="b-q" className="visually-hidden">Search exporters</label>
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="b-q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search organic hoodies, selvedge denim, LWG boots..."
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
              aria-label="Filter by certification"
              value={cert}
              onChange={(e) => setCert(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Certifications</option>
              {certifications.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                aria-label="Filter by export market"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Markets</option>
                {EXPORT_MARKETS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <Button
                variant="outline"
                size="sm"
                aria-label="Reset filters"
                onClick={() => {
                  setQuery("");
                  setSector("");
                  setCert("");
                  setMarket("");
                }}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </search>

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((factory) => (
          <Card key={factory.id} className="hover:border-emerald-300 transition-colors">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      {factory.factory_code}
                    </span>
                    <BrokerRiskBadge score={factory.broker_risk_score} />
                  </div>
                  <h2 className="mt-2 text-lg font-extrabold text-slate-900">
                    {factory.registered_name}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                      {factory.industrial_cluster}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="h-3.5 w-3.5 text-sky-700" />
                      {factory.export_status}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">{factory.core_products}</p>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">MOQ & Lead Time</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {factory.moq_lead_time || "Contact directly"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Monthly Capacity</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {factory.monthly_capacity || "Verified on visit"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {factory.certifications.map((c) => (
                  <Badge key={c} tone="emerald">
                    <PackageCheck className="h-3 w-3" />
                    {c}
                  </Badge>
                ))}
              </div>

              {factory.contacts[0] && (
                <ContactReveal
                  factoryCode={factory.factory_code}
                  factoryName={factory.registered_name}
                  contact={factory.contacts[0]}
                  trackLabel="Commercial Export Contact (Buyer Track)"
                />
              )}

              <div className="flex justify-end">
                <Link
                  href={`/buyer/inspections?factoryId=${factory.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-emerald-800"
                >
                  <Video className="h-3.5 w-3.5 text-emerald-700" />
                  Book $199 Live Video Inspection →
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
