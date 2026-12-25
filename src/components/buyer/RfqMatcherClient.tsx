"use client";

import * as React from "react";
import { Sparkles, Upload, CheckCircle2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ContactReveal } from "@/components/shared/ContactReveal";
import type { RfqMatchResult, RfqRequirements } from "@/types/domain";

const SAMPLE_RFQS = [
  {
    label: "EU Organic Hoodies",
    text: "Sourcing 8,000 pcs heavyweight 400 GSM organic cotton fleece hoodies for Germany/Netherlands launch. Must have GOTS Organic and OEKO-TEX Standard 100 certifications. Target lead time 45 days. Direct vertical knitwear mill only, no buying houses.",
  },
  {
    label: "LWG Leather Boots",
    text: "Looking for direct factory producing full-grain cowhide Goodyear-welted boots for Japan and EU market. Initial trial order 600 pairs. Require LWG Gold Rated tannery and BSCI audit. Target 50 days.",
  },
  {
    label: "FSC Export Cartons",
    text: "Need 5-ply corrugated master cartons and LDPE garment polybags for our RMG supplier network. 25,000 pcs monthly recurring. FSC Mix or BRCGS Packaging preferred.",
  },
];

export function RfqMatcherClient() {
  const [rfqText, setRfqText] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [requirements, setRequirements] = React.useState<RfqRequirements | null>(null);
  const [matches, setMatches] = React.useState<RfqMatchResult[] | null>(null);

  async function handleMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!rfqText.trim() && !file) {
      setError("Paste an RFQ specification or attach a PDF/image tech-pack.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append("rfqText", rfqText);
        fd.append("file", file);
        res = await fetch("/api/ai/rfq-match", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/ai/rfq-match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rfqText }),
        });
      }

      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        requirements?: RfqRequirements;
        matches?: RfqMatchResult[];
      };

      if (!res.ok || !json.ok) {
        setError(json.message || "AI matching failed.");
        return;
      }

      setRequirements(json.requirements ?? null);
      setMatches(json.matches ?? []);
    } catch {
      setError("Network error running AI RFQ matcher.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 mb-2">
          <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
          Gemini 2.5 Flash + pgvector Hybrid Semantic Match
        </div>
        <h1 className="text-2xl font-extrabold text-slate-950">AI Tech-Pack / RFQ Matcher</h1>
        <p className="text-sm text-slate-600">
          Paste your sourcing spec or upload a tech-pack PDF/image to rank the top 10 broker-free Bangladeshi exporters.
        </p>
      </div>

      <Card>
        <CardContent className="p-5">
          <form onSubmit={handleMatch} className="space-y-4">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-xs font-semibold text-slate-500">Quick sample RFQs:</span>
              {SAMPLE_RFQS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setRfqText(s.text)}
                  className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="rfq-input" className="block text-sm font-bold text-slate-800 mb-1.5">
                RFQ Specification / Product Brief
              </label>
              <textarea
                id="rfq-input"
                rows={4}
                value={rfqText}
                onChange={(e) => setRfqText(e.target.value)}
                placeholder="Describe product, GSM/materials, target quantity, required certifications (GOTS, OEKO-TEX, BSCI, LWG), destination market, and lead time..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Upload className="h-4 w-4 text-emerald-700" />
                <span>{file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : "Attach Tech-Pack PDF / Image (max 4 MB)"}</span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  className="visually-hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>

              <Button type="submit" size="lg" disabled={loading}>
                <Sparkles className="h-4 w-4" />
                {loading ? "Analyzing & Ranking..." : "Match Top 10 Factories"}
              </Button>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {requirements && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <h2 className="text-sm font-bold text-emerald-950">
              AI-Extracted Structured Requirements
            </h2>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-4 text-xs">
            <div>
              <span className="text-slate-500 block font-semibold">Detected Sector</span>
              <span className="font-bold text-slate-900">{requirements.sector || "Cross-sector"}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-semibold">Target Quantity / MOQ</span>
              <span className="font-bold text-slate-900">{requirements.target_quantity || "Flexible"}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-semibold">Lead Time</span>
              <span className="font-bold text-slate-900">{requirements.lead_time_preference || "Standard"}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-semibold">Certifications</span>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {requirements.required_certifications.length > 0 ? (
                  requirements.required_certifications.map((c) => (
                    <Badge key={c} tone="emerald">{c}</Badge>
                  ))
                ) : (
                  <span className="font-bold text-slate-700">Any verified</span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {matches && (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">
            Top {matches.length} Ranked Direct Factories
          </h2>
          <div className="space-y-4">
            {matches.map((m, idx) => (
              <Card key={m.factory.id}>
                <CardContent className="p-5 grid gap-4 lg:grid-cols-12 items-start">
                  <div className="lg:col-span-8 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-slate-900 text-white px-2 py-0.5 text-xs font-extrabold">
                        #{idx + 1}
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        {m.factory.factory_code}
                      </span>
                      <Badge tone="emerald">{m.similarity_score}% AI Match</Badge>
                      <Badge tone="slate">{m.factory.primary_sector}</Badge>
                    </div>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      {m.factory.registered_name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                      <span>{m.factory.industrial_cluster}</span>
                      <span>•</span>
                      <span>{m.factory.moq_lead_time}</span>
                    </div>
                    <p className="text-sm text-slate-700">{m.factory.core_products}</p>
                    <ul className="space-y-1 pt-1">
                      {m.match_reasons.map((r) => (
                        <li key={r} className="flex items-center gap-1.5 text-xs text-emerald-800 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="lg:col-span-4">
                    {m.factory.contacts[0] && (
                      <ContactReveal
                        factoryCode={m.factory.factory_code}
                        factoryName={m.factory.registered_name}
                        contact={m.factory.contacts[0]}
                        trackLabel="Commercial Export Line"
                      />
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
