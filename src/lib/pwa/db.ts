import Dexie, { type Table } from "dexie";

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

class UtpadonIndexDB extends Dexie {
  draftVisits!: Table<DraftVisit, number>;

  constructor() {
    super("UtpadonIndexFieldDB");
    this.version(1).stores({
      draftVisits: "++id, localId, status, createdAt, registered_name",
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
