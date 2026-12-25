"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Save, Send, CheckCircle2 } from "lucide-react";
import { Stepper } from "./Stepper";
import { GPSLock, type GpsFix } from "./GPSLock";
import { CameraCapture } from "./CameraCapture";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { getFieldDB, type DraftPhoto } from "@/lib/pwa/db";
import {
  CERTIFICATIONS,
  ENTITY_CLASSIFICATIONS,
  EXPORT_MARKETS,
  INDUSTRIAL_CLUSTERS,
  SECTORS,
  VENDOR_NEEDS,
} from "@/types/domain";
import { MAX_GPS_ACCURACY_M } from "@/lib/billing/credits";

export function IntakeWizard({ agentCode }: { agentCode: string }) {
  const router = useRouter();
  const [step, setStep] = React.useState(1);
  const [submitting, setSubmitting] = React.useState(false);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [duplicates, setDuplicates] = React.useState<Array<{ factory_code: string; distance_m: number }>>([]);

  // Form state
  const [registeredName, setRegisteredName] = React.useState("");
  const [entityClass, setEntityClass] = React.useState<string>(ENTITY_CLASSIFICATIONS[0]);
  const [sector, setSector] = React.useState<string>(SECTORS[0]);
  const [cluster, setCluster] = React.useState<string>(INDUSTRIAL_CLUSTERS[0]);
  const [address, setAddress] = React.useState("");
  const [workforce, setWorkforce] = React.useState("250 - 500");
  const [website, setWebsite] = React.useState("");
  const [gps, setGps] = React.useState<GpsFix | null>(null);

  const [coreProducts, setCoreProducts] = React.useState("");
  const [exportStatus, setExportStatus] = React.useState("Direct Exporter (80%+)");
  const [exportMarkets, setExportMarkets] = React.useState<string[]>(["EU (Germany / Netherlands / France)"]);
  const [moq, setMoq] = React.useState("1,000 pcs • 45 days");
  const [capacity, setCapacity] = React.useState("150,000 pcs/month");
  const [certs, setCerts] = React.useState<string[]>(["OEKO-TEX Standard 100"]);

  const [machinery, setMachinery] = React.useState("");
  const [rawMaterials, setRawMaterials] = React.useState("");
  const [vendorNeeds, setVendorNeeds] = React.useState<string[]>(["Rooftop Solar EPC"]);
  const [powerProfile, setPowerProfile] = React.useState("1.0 MW REB + 25,000 sq ft roof");

  const [photos, setPhotos] = React.useState<Array<DraftPhoto & { previewUrl?: string }>>([]);

  const [commName, setCommName] = React.useState("");
  const [commRole, setCommRole] = React.useState("Head of Merchandising");
  const [commPhone, setCommPhone] = React.useState("+8801");
  const [commEmail, setCommEmail] = React.useState("");
  const [procName, setProcName] = React.useState("");
  const [procRole, setProcRole] = React.useState("Procurement Manager");
  const [procPhone, setProcPhone] = React.useState("+8801");
  const [procEmail, setProcEmail] = React.useState("");
  const [waOptIn, setWaOptIn] = React.useState<"Yes" | "No">("Yes");

  function toggleArray(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  async function saveToIndexedDB(status: "draft" | "queued") {
    const db = getFieldDB();
    const now = new Date().toISOString();
    const cleanPhotos: DraftPhoto[] = photos.map(({ previewUrl: _omit, ...rest }) => rest);
    await db.draftVisits.add({
      localId: `local-${Date.now()}`,
      factoryCodeDraft: `DRAFT-${String(Date.now()).slice(-4)}`,
      status,
      createdAt: now,
      updatedAt: now,
      registered_name: registeredName || "Untitled Factory",
      entity_classification: entityClass,
      primary_sector: sector,
      industrial_cluster: cluster,
      physical_address: address,
      workforce_size: workforce,
      website_or_fb: website,
      gps_lat: gps?.lat ?? null,
      gps_lng: gps?.lng ?? null,
      gps_accuracy_m: gps?.accuracyM ?? null,
      core_products: coreProducts,
      export_status: exportStatus,
      export_markets: exportMarkets,
      moq_lead_time: moq,
      monthly_capacity: capacity,
      certifications: certs,
      machinery_observed: machinery,
      raw_materials: rawMaterials,
      vendor_needs: vendorNeeds,
      power_roof_profile: powerProfile,
      photos: cleanPhotos,
      commercial_contact_name: commName,
      commercial_contact_designation: commRole,
      commercial_contact_phone: commPhone,
      commercial_contact_email: commEmail,
      procurement_contact_name: procName,
      procurement_contact_designation: procRole,
      procurement_contact_phone: procPhone,
      procurement_contact_email: procEmail,
      whatsapp_opt_in: waOptIn,
    });
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    setStatusMessage(null);
    try {
      await saveToIndexedDB("draft");
      setStatusMessage({
        type: "ok",
        text: "Draft & watermarked photos saved offline to IndexedDB. Find it in the Queue tab anytime.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Could not save offline draft.",
      });
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmit() {
    setStatusMessage(null);

    if (!registeredName.trim() || !address.trim() || !coreProducts.trim()) {
      setStatusMessage({ type: "error", text: "Please complete Factory Name, Address, and Core Products." });
      setStep(1);
      return;
    }
    if (!gps) {
      setStatusMessage({ type: "error", text: "GPS lock is required before submission." });
      setStep(1);
      return;
    }
    if (gps.accuracyM > MAX_GPS_ACCURACY_M) {
      setStatusMessage({ type: "error", text: `GPS accuracy (±${gps.accuracyM}m) exceeds ${MAX_GPS_ACCURACY_M}m limit.` });
      setStep(1);
      return;
    }
    if (duplicates.length > 0) {
      setStatusMessage({
        type: "error",
        text: `Blocked: duplicate factory ${duplicates[0].factory_code} found ${duplicates[0].distance_m}m away.`,
      });
      setStep(1);
      return;
    }
    if (!commName.trim() || !procName.trim()) {
      setStatusMessage({ type: "error", text: "Enter both Commercial Export and Procurement contact details." });
      setStep(5);
      return;
    }

    if (!navigator.onLine) {
      await saveToIndexedDB("queued");
      setStatusMessage({
        type: "ok",
        text: "You are offline — visit queued in IndexedDB! It will sync automatically once connected.",
      });
      router.push("/agent/queue");
      return;
    }

    setSubmitting(true);
    try {
      // Pattern 7.1: Request Signed Upload URLs and PUT blobs directly to Supabase Storage
      const evidencePaths: Array<{ evidence_type: DraftPhoto["evidence_type"]; storage_path: string }> = [];
      const draftCode = `UIX-${String(Date.now()).slice(-5)}`;

      for (const p of photos) {
        const urlRes = await fetch("/api/agent/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ factoryCode: draftCode, fileType: p.evidence_type }),
        });
        const urlJson = (await urlRes.json()) as {
          ok?: boolean;
          storagePath?: string;
          signedUrl?: string | null;
          mode?: string;
        };
        if (urlJson.ok && urlJson.storagePath) {
          if (urlJson.mode === "supabase_signed_url" && urlJson.signedUrl) {
            await fetch(urlJson.signedUrl, {
              method: "PUT",
              headers: { "Content-Type": "image/jpeg" },
              body: p.blob,
            });
          }
          evidencePaths.push({
            evidence_type: p.evidence_type,
            storage_path: urlJson.storagePath,
          });
        }
      }

      // Send tiny <5 KB JSON metadata payload to /api/agent/submit
      const submitRes = await fetch("/api/agent/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registered_name: registeredName.trim(),
          entity_classification: entityClass,
          primary_sector: sector,
          industrial_cluster: cluster,
          physical_address: address.trim(),
          workforce_size: workforce,
          website_or_fb: website.trim(),
          gps_lat: gps.lat,
          gps_lng: gps.lng,
          gps_accuracy_m: gps.accuracyM,
          core_products: coreProducts.trim(),
          export_status: exportStatus,
          export_markets: exportMarkets,
          moq_lead_time: moq,
          monthly_capacity: capacity,
          certifications: certs,
          machinery_observed: machinery,
          raw_materials: rawMaterials,
          vendor_needs: vendorNeeds,
          power_roof_profile: powerProfile,
          whatsapp_opt_in: waOptIn,
          commercial_contact: {
            name: commName.trim(),
            designation: commRole.trim(),
            phone: commPhone.trim(),
            email: commEmail.trim(),
          },
          procurement_contact: {
            name: procName.trim(),
            designation: procRole.trim(),
            phone: procPhone.trim(),
            email: procEmail.trim(),
          },
          evidence_paths: evidencePaths,
        }),
      });

      const submitJson = (await submitRes.json()) as {
        ok?: boolean;
        message?: string;
        factory?: { factory_code: string; registered_name: string };
      };

      if (!submitRes.ok || !submitJson.ok) {
        setStatusMessage({ type: "error", text: submitJson.message || "Submission failed." });
        return;
      }

      setStatusMessage({
        type: "ok",
        text: `Submitted! Assigned ${submitJson.factory?.factory_code} (${submitJson.factory?.registered_name}). Gemini OCR enrichment triggered in background.`,
      });
    } catch {
      await saveToIndexedDB("queued");
      setStatusMessage({
        type: "ok",
        text: "Network interrupted — saved securely to offline IndexedDB Queue for retry.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950">New Factory Verification Visit</h1>
          <p className="text-xs text-slate-600">
            5-step offline-ready intake • Earn ৳250 upon Admin approval
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleSaveDraft} disabled={savingDraft}>
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          {savingDraft ? "Saving..." : "Save Offline Draft"}
        </Button>
      </div>

      <Stepper currentStep={step} onSelectStep={setStep} />

      {statusMessage && (
        <div
          role={statusMessage.type === "error" ? "alert" : "status"}
          className={`mb-4 flex items-start gap-2 rounded-xl border p-3.5 text-sm font-medium ${
            statusMessage.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {statusMessage.type === "ok" && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <Card>
        <CardContent className="space-y-4">
          {step === 1 && (
            <>
              <h2 className="text-base font-bold text-slate-900">Step 1: Identity & GPS Lock</h2>
              <GPSLock value={gps} onChange={setGps} onDuplicatesChange={setDuplicates} />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="f-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Registered Factory Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="f-name"
                    required
                    value={registeredName}
                    onChange={(e) => setRegisteredName(e.target.value)}
                    placeholder="e.g., Green Valley Knitwear Ltd."
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="f-class" className="block text-xs font-bold text-slate-700 mb-1">
                    Entity Classification
                  </label>
                  <select
                    id="f-class"
                    value={entityClass}
                    onChange={(e) => setEntityClass(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {ENTITY_CLASSIFICATIONS.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-sector" className="block text-xs font-bold text-slate-700 mb-1">
                    Primary Sector
                  </label>
                  <select
                    id="f-sector"
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {SECTORS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-cluster" className="block text-xs font-bold text-slate-700 mb-1">
                    Industrial Cluster
                  </label>
                  <select
                    id="f-cluster"
                    value={cluster}
                    onChange={(e) => setCluster(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {INDUSTRIAL_CLUSTERS.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-workforce" className="block text-xs font-bold text-slate-700 mb-1">
                    Workforce Size
                  </label>
                  <select
                    id="f-workforce"
                    value={workforce}
                    onChange={(e) => setWorkforce(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option>50 - 150</option>
                    <option>150 - 250</option>
                    <option>250 - 500</option>
                    <option>500 - 1,000</option>
                    <option>1,000 - 2,000</option>
                    <option>2,000+</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="f-addr" className="block text-xs font-bold text-slate-700 mb-1">
                    Physical Gate Address <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="f-addr"
                    rows={2}
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Plot, Road, Mouza, Thana, District"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="f-web" className="block text-xs font-bold text-slate-700 mb-1">
                    Website or Facebook Page (optional)
                  </label>
                  <input
                    id="f-web"
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
                  />
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-base font-bold text-slate-900">Step 2: Buyer-Side Sourcing Intel</h2>
              <div className="space-y-4">
                <div>
                  <label htmlFor="f-products" className="block text-xs font-bold text-slate-700 mb-1">
                    Core Products Manufactured <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="f-products"
                    rows={3}
                    required
                    value={coreProducts}
                    onChange={(e) => setCoreProducts(e.target.value)}
                    placeholder="e.g., 380 GSM organic cotton hoodies, fleece joggers, combed jersey tees"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="f-exp-status" className="block text-xs font-bold text-slate-700 mb-1">
                      Export Status
                    </label>
                    <input
                      id="f-exp-status"
                      value={exportStatus}
                      onChange={(e) => setExportStatus(e.target.value)}
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="f-moq" className="block text-xs font-bold text-slate-700 mb-1">
                      MOQ & Lead Time
                    </label>
                    <input
                      id="f-moq"
                      value={moq}
                      onChange={(e) => setMoq(e.target.value)}
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="f-cap" className="block text-xs font-bold text-slate-700 mb-1">
                      Monthly Capacity
                    </label>
                    <input
                      id="f-cap"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>
                <fieldset>
                  <legend className="text-xs font-bold text-slate-700 mb-2">Export Markets</legend>
                  <div className="flex flex-wrap gap-2">
                    {EXPORT_MARKETS.map((m) => {
                      const active = exportMarkets.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleArray(exportMarkets, m, setExportMarkets)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="text-xs font-bold text-slate-700 mb-2">Compliance Certifications Observed</legend>
                  <div className="flex flex-wrap gap-2">
                    {CERTIFICATIONS.map((c) => {
                      const active = certs.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => toggleArray(certs, c, setCerts)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-base font-bold text-slate-900">Step 3: Vendor-Side Buying Signals</h2>
              <div className="space-y-4">
                <div>
                  <label htmlFor="f-machinery" className="block text-xs font-bold text-slate-700 mb-1">
                    Machinery Observed on Floor
                  </label>
                  <textarea
                    id="f-machinery"
                    rows={2}
                    value={machinery}
                    onChange={(e) => setMachinery(e.target.value)}
                    placeholder="e.g., 24 Fukuhara circular knitters, 180 Juki sewing machines"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="f-materials" className="block text-xs font-bold text-slate-700 mb-1">
                    Key Raw Materials Consumed
                  </label>
                  <input
                    id="f-materials"
                    value={rawMaterials}
                    onChange={(e) => setRawMaterials(e.target.value)}
                    placeholder="e.g., 30/1 combed cotton yarn, reactive dyes, polybags"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="f-power" className="block text-xs font-bold text-slate-700 mb-1">
                    Power & Roof Profile (for Solar EPCs)
                  </label>
                  <input
                    id="f-power"
                    value={powerProfile}
                    onChange={(e) => setPowerProfile(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
                  />
                </div>
                <fieldset>
                  <legend className="text-xs font-bold text-slate-700 mb-2">Immediate Vendor Needs</legend>
                  <div className="flex flex-wrap gap-2">
                    {VENDOR_NEEDS.map((n) => {
                      const active = vendorNeeds.includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => toggleArray(vendorNeeds, n, setVendorNeeds)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="text-base font-bold text-slate-900">Step 4: Forced Live Photos & Watermarking</h2>
              <CameraCapture
                factoryName={registeredName}
                agentCode={agentCode}
                gpsLat={gps?.lat ?? null}
                gpsLng={gps?.lng ?? null}
                gpsAccuracyM={gps?.accuracyM ?? null}
                photos={photos}
                onChange={setPhotos}
              />
            </>
          )}

          {step === 5 && (
            <>
              <h2 className="text-base font-bold text-slate-900">Step 5: Separated Contacts & WhatsApp Opt-In</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-sky-900">
                    Commercial / Export Contact (Global Buyers)
                  </div>
                  <input
                    placeholder="Full Name *"
                    value={commName}
                    onChange={(e) => setCommName(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  <input
                    placeholder="Designation"
                    value={commRole}
                    onChange={(e) => setCommRole(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="+8801XXXXXXXXX *"
                    value={commPhone}
                    onChange={(e) => setCommPhone(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono"
                  />
                  <input
                    type="email"
                    placeholder="export@factory.com.bd"
                    value={commEmail}
                    onChange={(e) => setCommEmail(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    Procurement Contact (Local B2B Vendors)
                  </div>
                  <input
                    placeholder="Full Name *"
                    value={procName}
                    onChange={(e) => setProcName(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  <input
                    placeholder="Designation"
                    value={procRole}
                    onChange={(e) => setProcRole(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="+8801XXXXXXXXX *"
                    value={procPhone}
                    onChange={(e) => setProcPhone(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono"
                  />
                  <input
                    type="email"
                    placeholder="purchase@factory.com.bd"
                    value={procEmail}
                    onChange={(e) => setProcEmail(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-[#dde5e1] bg-[#f8fbfa] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waOptIn === "Yes"}
                  onChange={(e) => setWaOptIn(e.target.checked ? "Yes" : "No")}
                  className="mt-1 h-4 w-4 accent-emerald-700"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong className="text-slate-900 block">60-Day WhatsApp Freshness Opt-In</strong>
                  Factory manager consented to receive automated Bangla/Banglish capacity check-in messages from <strong className="font-semibold">UtpadonIndex Verified</strong> every 60 days.
                </span>
              </label>
            </>
          )}

          {/* Footer Wizard Navigation */}
          <div className="flex items-center justify-between gap-3 border-t border-[#edf2ef] pt-4">
            <Button
              variant="outline"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            {step < 5 ? (
              <Button onClick={() => setStep((s) => Math.min(5, s + 1))}>
                Next Step
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={submitting}>
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Submitting..." : "Submit for Admin Audit"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
