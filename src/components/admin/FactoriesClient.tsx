"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  MessageCircle,
  RefreshCw,
  Search,
  Download,
  Edit3,
  Sparkles,
  Trash2,
  RotateCcw,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { BrokerRiskBadge, VerificationBadge } from "@/components/shared/VerificationBadge";
import { hasPermission } from "@/lib/rbac";
import { VENDOR_SPAM_CAP_30D } from "@/lib/billing/credits";
import type {
  FactoryWithContacts,
  GroupedTaxonomies,
  SessionAuthz,
  VerificationStatus,
  WhatsAppRefreshLog,
} from "@/types/domain";
import { daysUntil, downloadCsv, formatDhakaDateTime } from "@/lib/utils";

interface EditableContact {
  id: string;
  purpose: string;
  full_name: string;
  designation: string;
  phone_e164: string;
  email: string;
  unlock_count_30d: number;
}

export function FactoriesClient({
  factories: initialFactories,
  initialLogs,
  taxonomies,
  authz,
}: {
  factories: FactoryWithContacts[];
  initialLogs: WhatsAppRefreshLog[];
  taxonomies: GroupedTaxonomies;
  authz: SessionAuthz;
}) {
  const router = useRouter();
  const [factories, setFactories] = React.useState(initialFactories);
  const [query, setQuery] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState("all");
  const [filterSector, setFilterSector] = React.useState("all");
  const [filterCluster, setFilterCluster] = React.useState("all");
  const [filterRisk, setFilterRisk] = React.useState<"all" | "high" | "medium" | "low">("all");
  const [filterFresh, setFilterFresh] = React.useState<"all" | "due_now" | "cooldown">("all");

  const [logs, setLogs] = React.useState(initialLogs);
  const [logsOpen, setLogsOpen] = React.useState(false);
  const [triggering, setTriggering] = React.useState(false);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Inspector / Editor Modal state
  const [editing, setEditing] = React.useState<FactoryWithContacts | null>(null);
  const [editTab, setEditTab] = React.useState<"profile" | "contacts" | "danger">("profile");
  const [busy, setBusy] = React.useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");

  // Form fields
  const [fName, setFName] = React.useState("");
  const [fClass, setFClass] = React.useState("");
  const [fSector, setFSector] = React.useState("");
  const [fCluster, setFCluster] = React.useState("");
  const [fAddr, setFAddr] = React.useState("");
  const [fWorkforce, setFWorkforce] = React.useState("");
  const [fStatus, setFStatus] = React.useState<VerificationStatus>("approved");
  const [fOptIn, setFOptIn] = React.useState<"Yes" | "No">("Yes");
  const [fProducts, setFProducts] = React.useState("");
  const [fMoq, setFMoq] = React.useState("");
  const [fCapacity, setFCapacity] = React.useState("");
  const [fMachinery, setFMachinery] = React.useState("");
  const [fNotes, setFNotes] = React.useState("");
  const [editContacts, setEditContacts] = React.useState<EditableContact[]>([]);

  const canEdit = hasPermission(authz, "factories.edit");
  const canDelete = hasPermission(authz, "factories.delete");
  const canRefreshWa = hasPermission(authz, "whatsapp.refresh");
  const canEnrich = hasPermission(authz, "audits.decide");

  const hasCooldownContact = (f: FactoryWithContacts) =>
    f.contacts.some(
      (c) => c.purpose === "procurement_vendor" && c.unlock_count_30d >= VENDOR_SPAM_CAP_30D
    );

  const visible = React.useMemo(() => {
    return factories.filter((f) => {
      if (filterStatus !== "all" && f.status !== filterStatus) return false;
      if (filterSector !== "all" && f.primary_sector !== filterSector) return false;
      if (filterCluster !== "all" && f.industrial_cluster !== filterCluster) return false;
      if (filterRisk === "high" && f.broker_risk_score < 0.5) return false;
      if (filterRisk === "medium" && (f.broker_risk_score < 0.25 || f.broker_risk_score >= 0.5)) return false;
      if (filterRisk === "low" && f.broker_risk_score >= 0.25) return false;
      if (filterFresh === "due_now" && (f.whatsapp_opt_in !== "Yes" || daysUntil(f.next_refresh_due_at) > 0)) {
        return false;
      }
      if (filterFresh === "cooldown" && !hasCooldownContact(f)) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = [
          f.factory_code,
          f.registered_name,
          f.core_products,
          f.primary_sector,
          f.industrial_cluster,
          ...f.contacts.map((c) => `${c.full_name} ${c.phone_display}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [factories, filterStatus, filterSector, filterCluster, filterRisk, filterFresh, query]);

  function openEditor(f: FactoryWithContacts) {
    setEditing(f);
    setEditTab("profile");
    setDeleteConfirmText("");
    setFName(f.registered_name);
    setFClass(f.entity_classification);
    setFSector(f.primary_sector);
    setFCluster(f.industrial_cluster);
    setFAddr(f.physical_address ?? "");
    setFWorkforce(f.workforce_size ?? "");
    setFStatus(f.status);
    setFOptIn(f.whatsapp_opt_in === "Yes" ? "Yes" : "No");
    setFProducts(f.core_products);
    setFMoq(f.moq_lead_time ?? "");
    setFCapacity(f.monthly_capacity ?? "");
    setFMachinery(f.machinery_observed ?? "");
    setFNotes(f.audit_notes ?? "");
    setEditContacts(
      f.contacts.map((c) => ({
        id: c.id,
        purpose: c.purpose,
        full_name: c.full_name,
        designation: c.designation ?? "",
        phone_e164: c.phone_display,
        email: c.email_display ?? "",
        unlock_count_30d: c.unlock_count_30d,
      }))
    );
  }

  async function handleSaveFactory(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !canEdit) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/factories/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registered_name: fName.trim(),
          entity_classification: fClass,
          primary_sector: fSector,
          industrial_cluster: fCluster,
          physical_address: fAddr.trim() || null,
          workforce_size: fWorkforce.trim() || null,
          status: fStatus,
          whatsapp_opt_in: fOptIn,
          core_products: fProducts.trim(),
          moq_lead_time: fMoq.trim() || null,
          monthly_capacity: fCapacity.trim() || null,
          machinery_observed: fMachinery.trim() || null,
          audit_notes: fNotes.trim() || null,
          contacts: editContacts.map((c) => ({
            id: c.id,
            full_name: c.full_name.trim(),
            designation: c.designation.trim() || null,
            phone_e164: c.phone_e164.trim(),
            email: c.email.trim() || null,
          })),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        factory?: FactoryWithContacts;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.factory) {
        setBanner({ tone: "err", text: json.message || "Failed to update factory." });
        return;
      }
      setFactories((prev) => prev.map((f) => (f.id === editing.id ? json.factory! : f)));
      setEditing(json.factory);
      setBanner({ tone: "ok", text: `Saved changes for ${json.factory.factory_code}.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleResetCooldown(contactId: string) {
    if (!editing || !canEdit) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/contacts/${contactId}/reset-cooldown`, {
        method: "POST",
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setBanner({ tone: "err", text: json.message || "Failed to reset cooldown." });
        return;
      }
      setEditContacts((prev) =>
        prev.map((c) => (c.id === contactId ? { ...c, unlock_count_30d: 0 } : c))
      );
      setFactories((prev) =>
        prev.map((f) =>
          f.id === editing.id
            ? {
                ...f,
                contacts: f.contacts.map((c) =>
                  c.id === contactId ? { ...c, unlock_count_30d: 0, in_cooldown: false } : c
                ),
              }
            : f
        )
      );
      setBanner({ tone: "ok", text: `Reset 30-day anti-spam cooldown for ${editing.factory_code}.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRerunAi() {
    if (!editing || !canEnrich) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factoryId: editing.id }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        broker_risk_score?: number;
        ai_extracted_json?: FactoryWithContacts["ai_extracted_json"];
      };
      if (!res.ok || !json.ok) {
        setBanner({ tone: "err", text: "AI enrichment re-run failed." });
        return;
      }
      setFactories((prev) =>
        prev.map((f) =>
          f.id === editing.id
            ? {
                ...f,
                broker_risk_score: json.broker_risk_score ?? f.broker_risk_score,
                ai_extracted_json: json.ai_extracted_json ?? f.ai_extracted_json,
              }
            : f
        )
      );
      setBanner({ tone: "ok", text: `Gemini OCR & embeddings refreshed for ${editing.factory_code}.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFactory() {
    if (!editing || !canDelete || deleteConfirmText.trim() !== editing.factory_code) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/factories/${editing.id}`, { method: "DELETE" });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setBanner({ tone: "err", text: json.message || "Could not delete factory." });
        return;
      }
      const removedCode = editing.factory_code;
      setFactories((prev) => prev.filter((f) => f.id !== editing.id));
      setEditing(null);
      setBanner({ tone: "ok", text: `Permanently deleted ${removedCode} from the Master Registry.` });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function triggerRefreshWave() {
    setTriggering(true);
    setBanner(null);
    const res = await fetch("/api/cron/whatsapp-refresh", { method: "POST" });
    const json = (await res.json()) as {
      ok?: boolean;
      count?: number;
      sent?: Array<{ factory_code: string; phone: string }>;
    };
    if (res.ok && json.ok) {
      setBanner({
        tone: "ok",
        text: `Dispatched ${json.count ?? 0} Bangla/Banglish 60-day WhatsApp refresh template(s).`,
      });
      if ((json.count ?? 0) > 0) {
        const now = new Date().toISOString();
        setLogs((prev) => [
          ...(json.sent ?? []).map((s, idx) => ({
            id: `wa-new-${Date.now()}-${idx}`,
            factory_id: "",
            factory_code: s.factory_code,
            factory_name: s.factory_code,
            contact_phone: s.phone,
            wa_message_id: `wamid.sim.${idx}`,
            direction: "outbound" as const,
            message_type: "template" as const,
            raw_content: "UtpadonIndex Verified 60-day capacity refresh template sent.",
            ai_parsed_update: null,
            created_at: now,
          })),
          ...prev,
        ]);
      }
    }
    setTriggering(false);
  }

  function handleExportCsv() {
    downloadCsv(
      `utpadonindex-factories-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Factory Code",
        "Registered Name",
        "Classification",
        "Sector",
        "Cluster",
        "Status",
        "Broker Risk",
        "WhatsApp Opt-In",
        "Core Products",
      ],
      visible.map((f) => [
        f.factory_code,
        f.registered_name,
        f.entity_classification,
        f.primary_sector,
        f.industrial_cluster,
        f.status,
        f.broker_risk_score.toFixed(2),
        f.whatsapp_opt_in,
        f.core_products,
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Master UIX Factory Registry</h1>
          <p className="text-sm text-slate-600">
            Deduplicated ground-truth entity graph, contact cooldown overrides &amp; 60-day WhatsApp freshness tracker.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => setLogsOpen(true)}>
            <MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            WhatsApp Logs ({logs.length})
          </Button>
          {canRefreshWa && (
            <Button size="sm" onClick={triggerRefreshWave} disabled={triggering}>
              <RefreshCw className={`h-4 w-4 ${triggering ? "animate-spin" : ""}`} aria-hidden="true" />
              {triggering ? "Sending Wave..." : "Run 60-Day Refresh Wave"}
            </Button>
          )}
        </div>
      </div>

      {banner && (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.tone === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Search + Multi-Facet Filters */}
      <div className="grid gap-2.5 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code, name, product, contact..."
            aria-label="Search factories"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by sector"
          value={filterSector}
          onChange={(e) => setFilterSector(e.target.value)}
          className="md:col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
        >
          <option value="all">All Sectors</option>
          {taxonomies.sectors.map((s) => (
            <option key={s.id} value={s.label}>{s.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter by cluster"
          value={filterCluster}
          onChange={(e) => setFilterCluster(e.target.value)}
          className="md:col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
        >
          <option value="all">All Clusters</option>
          {taxonomies.industrial_clusters.map((c) => (
            <option key={c.id} value={c.label}>{c.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter by broker risk"
          value={filterRisk}
          onChange={(e) => setFilterRisk(e.target.value as typeof filterRisk)}
          className="md:col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
        >
          <option value="all">Any Broker Risk</option>
          <option value="high">High (≥ 0.50)</option>
          <option value="medium">Medium (0.25–0.49)</option>
          <option value="low">Low (&lt; 0.25)</option>
        </select>
        <select
          aria-label="Filter by freshness or cooldown"
          value={filterFresh}
          onChange={(e) => setFilterFresh(e.target.value as typeof filterFresh)}
          className="md:col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
        >
          <option value="all">All Freshness</option>
          <option value="due_now">WA Refresh Due</option>
          <option value="cooldown">Cooldown Capped (8/8)</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {["all", "approved", "pending_audit", "needs_refresh", "flagged_broker", "rejected"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                filterStatus === st
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {st.replace("_", " ")}
            </button>
          ))}
        </div>
        <span className="text-xs font-semibold text-slate-500">
          Showing {visible.length} of {factories.length}
        </span>
      </div>

      <Card>
        <div tabIndex={0} role="region" aria-labelledby="master-uix-caption" className="uix-table-region">
          <table className="uix-table-stack text-left text-sm">
            <caption id="master-uix-caption" className="visually-hidden">
              Master UtpadonIndex factory entities
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Factory</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Sector &amp; Cluster</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Broker Risk</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">60d Refresh</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {visible.map((f) => {
                const dueIn = daysUntil(f.next_refresh_due_at);
                const cooldown = hasCooldownContact(f);
                return (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <th className="px-4 py-3 font-semibold text-slate-900">
                      <span className="font-mono text-xs text-emerald-800 block">
                        {f.factory_code}
                      </span>
                      <span>{f.registered_name}</span>
                      {cooldown && (
                        <Badge tone="blue" className="mt-1">
                          <Lock className="h-3 w-3" aria-hidden="true" /> Cooldown (8/8)
                        </Badge>
                      )}
                    </th>
                    <td data-label="Sector & Cluster" className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-semibold text-slate-800">{f.primary_sector}</div>
                      <div>{f.industrial_cluster}</div>
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <VerificationBadge status={f.status} />
                    </td>
                    <td data-label="Broker Risk" className="px-4 py-3">
                      <BrokerRiskBadge score={f.broker_risk_score} />
                    </td>
                    <td data-label="60d Refresh" className="px-4 py-3 text-xs">
                      {f.whatsapp_opt_in !== "Yes" ? (
                        <Badge tone="slate">Opted Out</Badge>
                      ) : dueIn <= 0 ? (
                        <Badge tone="amber">Due now ({dueIn}d)</Badge>
                      ) : (
                        <span className="text-slate-600 font-medium">In {dueIn} days</span>
                      )}
                    </td>
                    <td data-label="Action" className="px-4 py-3">
                      <Button size="sm" variant="outline" onClick={() => openEditor(f)}>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect / Edit
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Factory Inspector & Editor Modal */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `${editing.factory_code} — ${editing.registered_name}` : "Factory"}
        description="Edit entity details, manage contacts & anti-spam cooldowns, re-run AI enrichment, or delete duplicates."
        maxWidthClass="max-w-3xl"
      >
        {editing && (
          <div className="space-y-4">
            <div role="tablist" aria-label="Factory editor tabs" className="flex gap-1 border-b border-[#edf2ef]">
              {(
                [
                  { id: "profile", label: "Profile & Status" },
                  { id: "contacts", label: `Contacts & Cooldown (${editContacts.length})` },
                  { id: "danger", label: "AI & Danger Zone" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={editTab === t.id}
                  onClick={() => setEditTab(t.id)}
                  className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    editTab === t.id
                      ? "border-emerald-700 text-emerald-800"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {editTab !== "danger" ? (
              <form onSubmit={handleSaveFactory} className="space-y-4 max-h-[62vh] overflow-y-auto pr-1">
                {editTab === "profile" && (
                  <div className="space-y-3">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="ef-name" className="block text-xs font-bold text-slate-700 mb-1">
                          Registered Name
                        </label>
                        <input
                          id="ef-name"
                          disabled={!canEdit}
                          value={fName}
                          onChange={(e) => setFName(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label htmlFor="ef-status" className="block text-xs font-bold text-slate-700 mb-1">
                          Verification Status
                        </label>
                        <select
                          id="ef-status"
                          disabled={!canEdit}
                          value={fStatus}
                          onChange={(e) => setFStatus(e.target.value as VerificationStatus)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50"
                        >
                          <option value="approved">Approved</option>
                          <option value="pending_audit">Pending Audit</option>
                          <option value="needs_refresh">Needs Refresh</option>
                          <option value="flagged_broker">Flagged Broker</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="ef-class" className="block text-xs font-bold text-slate-700 mb-1">
                          Entity Classification
                        </label>
                        <select
                          id="ef-class"
                          disabled={!canEdit}
                          value={fClass}
                          onChange={(e) => setFClass(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs disabled:bg-slate-50"
                        >
                          {taxonomies.entity_classifications.map((ec) => (
                            <option key={ec.id} value={ec.label}>{ec.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ef-sector" className="block text-xs font-bold text-slate-700 mb-1">
                          Primary Sector
                        </label>
                        <select
                          id="ef-sector"
                          disabled={!canEdit}
                          value={fSector}
                          onChange={(e) => setFSector(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs disabled:bg-slate-50"
                        >
                          {taxonomies.sectors.map((s) => (
                            <option key={s.id} value={s.label}>{s.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ef-cluster" className="block text-xs font-bold text-slate-700 mb-1">
                          Industrial Cluster
                        </label>
                        <select
                          id="ef-cluster"
                          disabled={!canEdit}
                          value={fCluster}
                          onChange={(e) => setFCluster(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs disabled:bg-slate-50"
                        >
                          {taxonomies.industrial_clusters.map((c) => (
                            <option key={c.id} value={c.label}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor="ef-addr" className="block text-xs font-bold text-slate-700 mb-1">
                          Physical Address
                        </label>
                        <input
                          id="ef-addr"
                          disabled={!canEdit}
                          value={fAddr}
                          onChange={(e) => setFAddr(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label htmlFor="ef-wa" className="block text-xs font-bold text-slate-700 mb-1">
                          WhatsApp Opt-In
                        </label>
                        <select
                          id="ef-wa"
                          disabled={!canEdit}
                          value={fOptIn}
                          onChange={(e) => setFOptIn(e.target.value as "Yes" | "No")}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50"
                        >
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ef-products" className="block text-xs font-bold text-slate-700 mb-1">
                        Core Products
                      </label>
                      <textarea
                        id="ef-products"
                        rows={2}
                        disabled={!canEdit}
                        value={fProducts}
                        onChange={(e) => setFProducts(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                      />
                    </div>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="ef-work" className="block text-xs font-bold text-slate-700 mb-1">
                          Workforce
                        </label>
                        <input
                          id="ef-work"
                          disabled={!canEdit}
                          value={fWorkforce}
                          onChange={(e) => setFWorkforce(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label htmlFor="ef-moq" className="block text-xs font-bold text-slate-700 mb-1">
                          MOQ &amp; Lead Time
                        </label>
                        <input
                          id="ef-moq"
                          disabled={!canEdit}
                          value={fMoq}
                          onChange={(e) => setFMoq(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label htmlFor="ef-cap" className="block text-xs font-bold text-slate-700 mb-1">
                          Monthly Capacity
                        </label>
                        <input
                          id="ef-cap"
                          disabled={!canEdit}
                          value={fCapacity}
                          onChange={(e) => setFCapacity(e.target.value)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ef-mach" className="block text-xs font-bold text-slate-700 mb-1">
                        Machinery Observed
                      </label>
                      <input
                        id="ef-mach"
                        disabled={!canEdit}
                        value={fMachinery}
                        onChange={(e) => setFMachinery(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                      />
                    </div>

                    <div>
                      <label htmlFor="ef-notes" className="block text-xs font-bold text-slate-700 mb-1">
                        Audit Notes
                      </label>
                      <textarea
                        id="ef-notes"
                        rows={2}
                        disabled={!canEdit}
                        value={fNotes}
                        onChange={(e) => setFNotes(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                )}

                {editTab === "contacts" && (
                  <div className="space-y-3">
                    {editContacts.map((c, idx) => (
                      <div key={c.id} className="rounded-xl border border-[#dde5e1] bg-[#f8fbfa] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone={c.purpose === "commercial_export" ? "emerald" : "blue"}>
                            {c.purpose === "commercial_export" ? "Commercial Export (Buyer)" : "Procurement (Vendor)"}
                          </Badge>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-700">
                              30d unlocks: {c.unlock_count_30d} / {VENDOR_SPAM_CAP_30D}
                            </span>
                            {canEdit && c.unlock_count_30d > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => handleResetCooldown(c.id)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Reset Cooldown
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <input
                            aria-label={`${c.purpose} full name`}
                            disabled={!canEdit}
                            value={c.full_name}
                            onChange={(e) =>
                              setEditContacts((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, full_name: e.target.value } : it))
                              )
                            }
                            placeholder="Full Name"
                            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-50"
                          />
                          <input
                            aria-label={`${c.purpose} designation`}
                            disabled={!canEdit}
                            value={c.designation}
                            onChange={(e) =>
                              setEditContacts((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, designation: e.target.value } : it))
                              )
                            }
                            placeholder="Designation"
                            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-50"
                          />
                          <input
                            aria-label={`${c.purpose} phone`}
                            disabled={!canEdit}
                            value={c.phone_e164}
                            onChange={(e) =>
                              setEditContacts((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, phone_e164: e.target.value } : it))
                              )
                            }
                            placeholder="+8801..."
                            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono disabled:bg-slate-50"
                          />
                          <input
                            aria-label={`${c.purpose} email`}
                            disabled={!canEdit}
                            value={c.email}
                            onChange={(e) =>
                              setEditContacts((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, email: e.target.value } : it))
                              )
                            }
                            placeholder="email@factory.com.bd"
                            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-50"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2 border-t border-[#edf2ef] pt-3">
                  <Button variant="outline" onClick={() => setEditing(null)}>
                    Close
                  </Button>
                  {canEdit && (
                    <Button type="submit" disabled={busy}>
                      {busy ? "Saving..." : "Save Changes"}
                    </Button>
                  )}
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#dde5e1] bg-[#f8fbfa] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Refresh Gemini AI OCR &amp; Embedding</div>
                    <p className="text-xs text-slate-600">Re-computes broker risk score and 768-dim RFQ matching vector.</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleRerunAi} disabled={busy || !canEnrich}>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-run AI OCR
                  </Button>
                </div>

                {canDelete && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50/70 p-4 space-y-3">
                    <div>
                      <div className="text-sm font-bold text-rose-900">Delete Factory Permanently</div>
                      <p className="text-xs text-rose-800">
                        Removes contacts, evidence, unlocks, payouts, and inspection requests linked to{" "}
                        <strong>{editing.factory_code}</strong>. Type{" "}
                        <code className="font-mono font-bold bg-white px-1 rounded">{editing.factory_code}</code> to confirm.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        aria-label="Type factory code to confirm delete"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder={editing.factory_code}
                        className="flex-1 min-w-[160px] min-h-[40px] rounded-lg border border-rose-300 bg-white px-3 font-mono text-sm"
                      />
                      <Button
                        variant="danger"
                        disabled={busy || deleteConfirmText.trim() !== editing.factory_code}
                        onClick={handleDeleteFactory}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Delete Factory
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      {/* WhatsApp Logs Modal */}
      <ModalDialog
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title="WhatsApp 60-Day Refresh Logs"
        description="Outbound Bangla/Banglish Meta templates and Gemini-parsed inbound text/voice-note updates"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {logs.map((log) => (
            <div
              key={log.id}
              className={`rounded-xl border p-3.5 text-xs ${
                log.direction === "inbound"
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <Badge tone={log.direction === "inbound" ? "emerald" : "blue"}>
                    {log.direction} • {log.message_type}
                  </Badge>
                  <span className="font-mono font-bold text-slate-800">{log.factory_code}</span>
                </div>
                <span className="text-slate-500">{formatDhakaDateTime(log.created_at)}</span>
              </div>
              <p className="text-slate-800 leading-relaxed">{log.raw_content}</p>
              {log.ai_parsed_update && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 text-[11px] font-mono text-emerald-300">
                  {JSON.stringify(log.ai_parsed_update, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      </ModalDialog>
    </div>
  );
}
