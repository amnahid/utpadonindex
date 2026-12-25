"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { RefreshCw, Trash2, CheckCircle2, Clock, AlertTriangle } from "lucide-react";
import { getFieldDB, type DraftVisit } from "@/lib/pwa/db";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";

export default function AgentQueuePage() {
  const [syncingAll, setSyncingAll] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);

  const items = useLiveQuery(async () => {
    try {
      return await getFieldDB().draftVisits.orderBy("createdAt").reverse().toArray();
    } catch {
      return [] as DraftVisit[];
    }
  }, []) ?? [];

  async function syncOne(item: DraftVisit) {
    if (!item.id) return;
    const db = getFieldDB();
    await db.draftVisits.update(item.id, { status: "syncing", errorMessage: undefined });

    try {
      const evidencePaths = [];
      for (const p of item.photos) {
        const res = await fetch("/api/agent/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ factoryCode: item.factoryCodeDraft, fileType: p.evidence_type }),
        });
        const urlJson = (await res.json()) as {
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
          evidencePaths.push({ evidence_type: p.evidence_type, storage_path: urlJson.storagePath });
        }
      }

      const submitRes = await fetch("/api/agent/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registered_name: item.registered_name,
          entity_classification: item.entity_classification,
          primary_sector: item.primary_sector,
          industrial_cluster: item.industrial_cluster,
          physical_address: item.physical_address || item.industrial_cluster,
          workforce_size: item.workforce_size,
          website_or_fb: item.website_or_fb,
          gps_lat: item.gps_lat ?? 23.9845,
          gps_lng: item.gps_lng ?? 90.3312,
          gps_accuracy_m: item.gps_accuracy_m ?? 18,
          core_products: item.core_products || "Pending product details",
          export_status: item.export_status,
          export_markets: item.export_markets,
          moq_lead_time: item.moq_lead_time,
          monthly_capacity: item.monthly_capacity,
          certifications: item.certifications,
          machinery_observed: item.machinery_observed,
          raw_materials: item.raw_materials,
          vendor_needs: item.vendor_needs,
          power_roof_profile: item.power_roof_profile,
          whatsapp_opt_in: item.whatsapp_opt_in,
          commercial_contact: {
            name: item.commercial_contact_name || "Commercial Contact",
            designation: item.commercial_contact_designation || "Manager",
            phone: item.commercial_contact_phone || "+8801700000001",
            email: item.commercial_contact_email || "",
          },
          procurement_contact: {
            name: item.procurement_contact_name || "Procurement Contact",
            designation: item.procurement_contact_designation || "Manager",
            phone: item.procurement_contact_phone || "+8801700000002",
            email: item.procurement_contact_email || "",
          },
          evidence_paths: evidencePaths,
        }),
      });

      const json = (await submitRes.json()) as {
        ok?: boolean;
        message?: string;
        factory?: { factory_code: string };
      };
      if (!submitRes.ok || !json.ok) {
        await db.draftVisits.update(item.id, {
          status: "failed",
          errorMessage: json.message || "Sync failed.",
        });
        return;
      }

      await db.draftVisits.update(item.id, {
        status: "synced",
        syncedFactoryCode: json.factory?.factory_code,
        updatedAt: new Date().toISOString(),
      });
      setToast(`Synced ${item.registered_name} → ${json.factory?.factory_code}`);
    } catch {
      await db.draftVisits.update(item.id, {
        status: "failed",
        errorMessage: "Offline or network error during sync.",
      });
    }
  }

  async function handleSyncAll() {
    setSyncingAll(true);
    const pending = items.filter((i) => i.status !== "synced");
    for (const item of pending) {
      await syncOne(item);
    }
    setSyncingAll(false);
  }

  async function handleDelete(id?: number) {
    if (!id) return;
    await getFieldDB().draftVisits.delete(id);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950">Offline Sync Queue (IndexedDB)</h1>
          <p className="text-xs text-slate-600">
            Drafts and watermarked JPEG blobs stored locally via Dexie.js
          </p>
        </div>
        <Button
          size="sm"
          onClick={handleSyncAll}
          disabled={syncingAll || !items.some((i) => i.status !== "synced")}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? "animate-spin" : ""}`} />
          Sync All Pending
        </Button>
      </div>

      {toast && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          {toast}
        </div>
      )}

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm font-semibold text-slate-800">Offline queue is empty.</p>
            <p className="mt-1 text-xs text-slate-500">
              Save a draft from the Intake wizard to test offline IndexedDB persistence.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id}>
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {item.syncedFactoryCode || item.factoryCodeDraft}
                    </span>
                    {item.status === "synced" ? (
                      <Badge tone="emerald">
                        <CheckCircle2 className="h-3 w-3" /> Synced
                      </Badge>
                    ) : item.status === "failed" ? (
                      <Badge tone="rose">
                        <AlertTriangle className="h-3 w-3" /> Retry Needed
                      </Badge>
                    ) : (
                      <Badge tone="amber">
                        <Clock className="h-3 w-3" /> {item.status}
                      </Badge>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {item.registered_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {item.industrial_cluster} • {item.photos.length} watermarked photo(s)
                  </div>
                  {item.errorMessage && (
                    <div className="text-xs text-rose-700 font-medium">{item.errorMessage}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.status !== "synced" && (
                    <Button size="sm" onClick={() => syncOne(item)}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete draft"
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
