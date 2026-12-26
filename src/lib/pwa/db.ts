import Dexie, { type Table } from "dexie";
import type { GroupedTaxonomies, VerificationStatus } from "@/types/domain";

export type DraftPhotoType = "gate_photo" | "floor_photo" | "visiting_card" | "certificate";

export interface DraftPhoto {
  evidence_type: DraftPhotoType;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  capturedAt: string;
  watermarkText: string;
}

export interface DraftVisit {
  id?: number;
  localId: string;
  factoryCodeDraft: string;
  status: "draft" | "queued" | "syncing" | "synced" | "failed";
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;

  // Optional revision metadata when resuming a fix-and-resubmit offline
  reviseFactoryId?: string;
  reviseFactoryCode?: string;

  // Step 1: Identity & Location
  registered_name: string;
  entity_classification: string;
  primary_sector: string;
  industrial_cluster: string;
  physical_address: string;
  workforce_size: string;
  website_or_fb: string;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;

  // Step 2: Sourcing Intel (Buyer Side)
  core_products: string;
  export_status: string;
  export_markets: string[];
  moq_lead_time: string;
  monthly_capacity: string;
  certifications: string[];

  // Step 3: Buying Signals (Vendor Side)
  machinery_observed: string;
  raw_materials: string;
  vendor_needs: string[];
  power_roof_profile: string;

  // Step 4: Watermarked Photos (stored as Blobs in IndexedDB)
  photos: DraftPhoto[];

  // Step 5: Separated Contacts & Opt-in
  commercial_contact_name: string;
  commercial_contact_designation: string;
  commercial_contact_phone: string;
  commercial_contact_email: string;
  procurement_contact_name: string;
  procurement_contact_designation: string;
  procurement_contact_phone: string;
  procurement_contact_email: string;
  whatsapp_opt_in: "Yes" | "No";

  syncedFactoryCode?: string;
}

export interface CachedClusterFactory {
  id: string;
  factory_code: string;
  registered_name: string;
  industrial_cluster: string;
  primary_sector: string;
  status: VerificationStatus;
  gps_lat: number;
  gps_lng: number;
  last_verified_at: string;
  next_refresh_due_at: string;
  cached_at: string;
}

export interface CachedTaxonomiesRecord {
  id: string; // singleton "default"
  data: GroupedTaxonomies;
  cached_at: string;
}

class UtpadonIndexDB extends Dexie {
  draftVisits!: Table<DraftVisit, number>;
  cachedClusterFactories!: Table<CachedClusterFactory, string>;
  cachedTaxonomies!: Table<CachedTaxonomiesRecord, string>;

  constructor() {
    super("UtpadonIndexFieldDB");
    this.version(1).stores({
      draftVisits: "++id, localId, status, createdAt, registered_name",
    });
    this.version(2).stores({
      draftVisits: "++id, localId, status, createdAt, registered_name",
      cachedClusterFactories: "id, factory_code, industrial_cluster, status",
      cachedTaxonomies: "id",
    });
  }
}

let dbInstance: UtpadonIndexDB | null = null;

export function getFieldDB(): UtpadonIndexDB {
  if (typeof window === "undefined") {
    throw new Error("IndexedDB is only available in the browser.");
  }
  if (!dbInstance) {
    dbInstance = new UtpadonIndexDB();
  }
  return dbInstance;
}

export function clientHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
