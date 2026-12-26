"use client";

import * as React from "react";
import {
  ShieldCheck,
  Save,
  HardDrive,
  Trash2,
  Crosshair,
  Maximize2,
  UserCheck,
  PhoneCall,
} from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import type { PayoutMethod, Profile } from "@/types/domain";

export function AgentProfileClient({
  initialProfile,
  clusters,
  approvedVisits,
  completedInspections,
}: {
  initialProfile: Profile;
  clusters: string[];
  approvedVisits: number;
  completedInspections: number;
}) {
  const [profile, setProfile] = React.useState(initialProfile);
  const [fullName, setFullName] = React.useState(initialProfile.full_name);
  const [phone, setPhone] = React.useState(initialProfile.phone ?? "");
  const [primaryCluster, setPrimaryCluster] = React.useState(initialProfile.primary_cluster ?? "");
  const [payoutMethod, setPayoutMethod] = React.useState<PayoutMethod>(
    initialProfile.payout_method ?? "bkash"
  );
  const [payoutAccount, setPayoutAccount] = React.useState(initialProfile.payout_account ?? "");
  const [payoutAccountName, setPayoutAccountName] = React.useState(
    initialProfile.payout_account_name ?? initialProfile.full_name
  );
  const [dailyTarget, setDailyTarget] = React.useState(initialProfile.daily_visit_target ?? 5);
  const [saving, setSaving] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [idModalOpen, setIdModalOpen] = React.useState(false);

  // Diagnostics state
  const [cachedPins, setCachedPins] = React.useState<number>(0);
  const [draftCount, setDraftCount] = React.useState<number>(0);
  const [hasCachedTax, setHasCachedTax] = React.useState(false);
  const [gpsTestResult, setGpsTestResult] = React.useState<string | null>(null);

  const loadDiagnostics = React.useCallback(async () => {
    try {
      const db = getFieldDB();
      const [pins, drafts, tax] = await Promise.all([
        db.cachedClusterFactories.count(),
        db.draftVisits.count(),
        db.cachedTaxonomies.get("default"),
      ]);
      setCachedPins(pins);
      setDraftCount(drafts);
      setHasCachedTax(Boolean(tax));
    } catch {}
  }, []);

  React.useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/agent/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          primary_cluster: primaryCluster || null,
          payout_method: payoutMethod,
          payout_account: payoutAccount.trim() || null,
          payout_account_name: payoutAccountName.trim() || null,
          daily_visit_target: Number(dailyTarget),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        profile?: Profile;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.profile) {
        setToast({ tone: "err", text: json.message || "Could not save profile." });
        return;
      }
      setProfile(json.profile);
      setToast({ tone: "ok", text: "Payout account and field preferences saved." });
    } finally {
      setSaving(false);
    }
  }

  async function handleClearCache() {
    const db = getFieldDB();
    await db.cachedClusterFactories.clear();
    await db.cachedTaxonomies.clear();
    await loadDiagnostics();
    setToast({ tone: "ok", text: "Cleared offline cluster & taxonomy caches (drafts preserved)." });
  }

  function handleTestGps() {
    if (!("geolocation" in navigator)) {
      setGpsTestResult("Device geolocation not supported in this browser.");
      return;
    }
    setGpsTestResult("Testing sensor...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsTestResult(
          `OK: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`
        );
      },
      (err) => {
        setGpsTestResult(`Unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  const gateIdCard = (
    <div className="rounded-2xl border border-emerald-400/40 bg-gradient-to-br from-[#041711] via-[#072a1f] to-[#0a3c2d] p-5 text-white shadow-lg space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              UtpadonIndex Official
            </div>
            <div className="text-sm font-extrabold">Verified Field Agent Pass</div>
          </div>
        </div>
        <Badge tone="emerald">{profile.is_active ? "ACTIVE" : "INACTIVE"}</Badge>
      </div>

      <div className="border-y border-white/10 py-3.5 space-y-1">
        <div className="font-mono text-xs text-emerald-300 tracking-wider">
          {profile.agent_code || "UIX-AGT-04"}
        </div>
        <div className="text-2xl font-extrabold tracking-tight">{profile.full_name}</div>
        <div className="text-xs text-emerald-100/80">
          {profile.primary_cluster || "Bangladesh Industrial Field Operations"}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
            Approved Visits
          </div>
          <div className="text-lg font-extrabold tabular-nums">{approvedVisits}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
            Live Inspections
          </div>
          <div className="text-lg font-extrabold tabular-nums">{completedInspections}</div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl bg-black/30 px-3 py-2 text-[11px] text-emerald-100/90">
        <span className="inline-flex items-center gap-1.5">
          <PhoneCall className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          Verify: +880 1711-000001
        </span>
        <span className="font-mono text-emerald-300">utpadonindex.com</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          Digital Gate ID, Payout &amp; Diagnostics
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Present your verified agent pass at factory security gates, configure bKash/Nagad/bank payouts, and inspect offline storage.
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

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Digital Gate ID Card */}
        <div className="lg:col-span-5 space-y-3">
          {gateIdCard}
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setIdModalOpen(true)}
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            Present Full-Screen at Gate
          </Button>

          {/* Offline Diagnostics */}
          <Card>
            <CardHeader>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                PWA &amp; Offline Diagnostics
              </h2>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                  <div className="font-extrabold text-base text-slate-950">{draftCount}</div>
                  <div className="text-[10px] text-slate-500">Drafts</div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                  <div className="font-extrabold text-base text-slate-950">{cachedPins}</div>
                  <div className="text-[10px] text-slate-500">Cached Pins</div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                  <div className="font-extrabold text-base text-emerald-700">
                    {hasCachedTax ? "Ready" : "None"}
                  </div>
                  <div className="text-[10px] text-slate-500">Taxonomies</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={handleTestGps}>
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  Test GPS Sensor
                </Button>
                <Button size="sm" variant="ghost" onClick={handleClearCache}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                  Clear Offline Cache
                </Button>
              </div>
              {gpsTestResult && (
                <div className="font-mono text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2">
                  {gpsTestResult}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Payout & Preferences Form */}
        <Card className="lg:col-span-7 h-fit">
          <CardHeader>
            <h2 className="text-base font-bold text-slate-900">Payout Account &amp; Field Profile</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-bold text-slate-700 mb-1">
                    Field Phone Number
                  </label>
                  <input
                    id="prof-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+8801XXXXXXXXX"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="prof-cluster" className="block text-xs font-bold text-slate-700 mb-1">
                    Primary Industrial Cluster
                  </label>
                  <select
                    id="prof-cluster"
                    value={primaryCluster}
                    onChange={(e) => setPrimaryCluster(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Any Cluster</option>
                    {clusters.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prof-target" className="block text-xs font-bold text-slate-700 mb-1">
                    Daily Visit Target
                  </label>
                  <input
                    id="prof-target"
                    type="number"
                    min={1}
                    max={50}
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="border-t border-[#edf2ef] pt-4 space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Monthly Payout Destination
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  {(["bkash", "nagad", "bank"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayoutMethod(m)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold uppercase cursor-pointer ${
                        payoutMethod === m
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-payout-acc" className="block text-xs font-bold text-slate-700 mb-1">
                      {payoutMethod === "bank" ? "Bank Account Number / IBAN" : `${payoutMethod.toUpperCase()} Number`}
                    </label>
                    <input
                      id="prof-payout-acc"
                      value={payoutAccount}
                      onChange={(e) => setPayoutAccount(e.target.value)}
                      placeholder={payoutMethod === "bank" ? "1234-5678-9012" : "+8801XXXXXXXXX"}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-payout-holder" className="block text-xs font-bold text-slate-700 mb-1">
                      Account Holder Name
                    </label>
                    <input
                      id="prof-payout-holder"
                      value={payoutAccountName}
                      onChange={(e) => setPayoutAccountName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {saving ? "Saving..." : "Save Profile & Payout"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Full-Screen Gate Presentation Modal */}
      <ModalDialog
        open={idModalOpen}
        onClose={() => setIdModalOpen(false)}
        title="Official Field Agent Pass"
        description="Show this verified badge to factory gate security."
        maxWidthClass="max-w-md"
      >
        {gateIdCard}
      </ModalDialog>
    </div>
  );
}
