"use client";

import { getFieldDB, type DraftVisit } from "./db";

export interface DraftValidationResult {
  valid: boolean;
  missing: string[];
}

/**
 * Prevents incomplete offline drafts from silently submitting placeholder phones/addresses.
 */
export function validateDraftForSync(item: DraftVisit): DraftValidationResult {
  const missing: string[] = [];
  if (!item.registered_name || item.registered_name.trim().length < 2 || item.registered_name === "Untitled Factory") {
    missing.push("Factory name");
  }
  if (!item.physical_address || item.physical_address.trim().length < 4) {
    missing.push("Gate address");
  }
  if (item.gps_lat === null || item.gps_lng === null || item.gps_accuracy_m === null) {
    missing.push("GPS lock");
  }
  if (!item.core_products || item.core_products.trim().length < 4) {
    missing.push("Core products");
  }
  if (!item.commercial_contact_name || item.commercial_contact_name.trim().length < 2) {
    missing.push("Commercial contact name");
  }
  if (!item.commercial_contact_phone || item.commercial_contact_phone.trim().length < 10) {
    missing.push("Commercial phone");
  }
  if (!item.procurement_contact_name || item.procurement_contact_name.trim().length < 2) {
    missing.push("Procurement contact name");
  }
  if (!item.procurement_contact_phone || item.procurement_contact_phone.trim().length < 10) {
    missing.push("Procurement phone");
  }
  return { valid: missing.length === 0, missing };
}

export async function uploadWatermarkedBlob(
  factoryCode: string,
  fileType: "gate_photo" | "floor_photo" | "visiting_card" | "certificate" | "inspection_photo",
  blob: Blob
): Promise<string | null> {
  const res = await fetch("/api/agent/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ factoryCode, fileType }),
  });
  const urlJson = (await res.json()) as {
    ok?: boolean;
    storagePath?: string;
    signedUrl?: string | null;
    mode?: string;
  };
  if (!res.ok || !urlJson.ok || !urlJson.storagePath) return null;
  if (urlJson.mode === "supabase_signed_url" && urlJson.signedUrl) {
    const putRes = await fetch(urlJson.signedUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
    if (!putRes.ok) return null;
  }
  return urlJson.storagePath;
}

export async function syncDraftVisit(
  item: DraftVisit
): Promise<{ ok: true; factoryCode: string } | { ok: false; message: string; incomplete?: boolean }> {
  if (!item.id) return { ok: false, message: "Missing local draft ID." };
  const check = validateDraftForSync(item);
  const db = getFieldDB();

  if (!check.valid) {
    const message = `Incomplete draft — missing: ${check.missing.join(", ")}. Tap Resume & Edit to finish.`;
    await db.draftVisits.update(item.id, { status: "failed", errorMessage: message });
    return { ok: false, message, incomplete: true };
  }

  await db.draftVisits.update(item.id, { status: "syncing", errorMessage: undefined });

  try {
    const evidencePaths: Array<{
      evidence_type: DraftVisit["photos"][number]["evidence_type"];
      storage_path: string;
    }> = [];
    for (const p of item.photos) {
      const uploaded = await uploadWatermarkedBlob(
        item.reviseFactoryCode || item.factoryCodeDraft,
        p.evidence_type,
        p.blob
      );
      if (uploaded) {
        evidencePaths.push({ evidence_type: p.evidence_type, storage_path: uploaded });
      }
    }

    const endpoint = item.reviseFactoryId
      ? `/api/agent/submissions/${item.reviseFactoryId}`
      : "/api/agent/submit";
    const method = item.reviseFactoryId ? "PATCH" : "POST";

    const submitRes = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registered_name: item.registered_name,
        entity_classification: item.entity_classification,
        primary_sector: item.primary_sector,
        industrial_cluster: item.industrial_cluster,
        physical_address: item.physical_address,
        workforce_size: item.workforce_size,
        website_or_fb: item.website_or_fb,
        gps_lat: item.gps_lat,
        gps_lng: item.gps_lng,
        gps_accuracy_m: item.gps_accuracy_m,
        core_products: item.core_products,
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
          name: item.commercial_contact_name,
          designation: item.commercial_contact_designation || "Manager",
          phone: item.commercial_contact_phone,
          email: item.commercial_contact_email || "",
        },
        procurement_contact: {
          name: item.procurement_contact_name,
          designation: item.procurement_contact_designation || "Manager",
          phone: item.procurement_contact_phone,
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

    if (!submitRes.ok || !json.ok || !json.factory) {
      const message = json.message || "Sync failed.";
      await db.draftVisits.update(item.id, { status: "failed", errorMessage: message });
      return { ok: false, message };
    }

    await db.draftVisits.update(item.id, {
      status: "synced",
      syncedFactoryCode: json.factory.factory_code,
      errorMessage: undefined,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true, factoryCode: json.factory.factory_code };
  } catch {
    const message = "Offline or network error during sync.";
    await db.draftVisits.update(item.id, { status: "failed", errorMessage: message });
    return { ok: false, message };
  }
}

export const AUTO_SYNC_KEY = "uix_auto_sync";

export function isAutoSyncEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(AUTO_SYNC_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setAutoSyncEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(AUTO_SYNC_KEY, enabled ? "true" : "false");
  } catch {}
}
