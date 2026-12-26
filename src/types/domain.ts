export type UserRole = "agent" | "admin" | "vendor" | "buyer";

export type VerificationStatus =
  | "pending_audit"
  | "approved"
  | "rejected"
  | "flagged_broker"
  | "needs_refresh";

export type ContactPurpose = "commercial_export" | "procurement_vendor";

export type InspectionStatus =
  | "requested"
  | "assigned"
  | "in_progress"
  | "completed"
  | "cancelled";

export type PayoutMethod = "bkash" | "nagad" | "bank";

export type PayoutType = "factory_visit" | "live_inspection";

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  email?: string;
  company_name?: string | null;
  phone?: string | null;
  agent_code?: string | null;
  is_active: boolean;
  primary_cluster?: string | null;
  payout_method?: PayoutMethod | null;
  payout_account?: string | null;
  payout_account_name?: string | null;
  daily_visit_target?: number;
  created_at: string;
}

export interface AiExtractionField {
  field: string;
  label: string;
  agentValue: string;
  ocrValue: string;
  match: boolean;
  confidence: number;
}

export interface AiExtractedJson {
  ocr_factory_name?: string;
  ocr_address?: string;
  ocr_contact_name?: string;
  ocr_phone?: string;
  ocr_certifications?: string[];
  broker_risk_reasons?: string[];
  field_comparisons?: AiExtractionField[];
  model?: string;
  enriched_at?: string;
  summary?: string;
}

export interface Factory {
  id: string;
  factory_code: string;
  registered_name: string;
  entity_classification: string;
  primary_sector: string;
  industrial_cluster: string;
  physical_address: string | null;
  workforce_size: string | null;
  website_or_fb: string | null;

  gps_lat: number | null;
  gps_lng: number | null;
  gps_accuracy_m: number | null;

  core_products: string;
  export_status: string | null;
  export_markets: string[];
  moq_lead_time: string | null;
  monthly_capacity: string | null;
  certifications: string[];

  machinery_observed: string | null;
  raw_materials: string | null;
  vendor_needs: string[];
  power_roof_profile: string | null;

  broker_risk_score: number;
  ai_extracted_json: AiExtractedJson;
  embedding?: number[];
  whatsapp_opt_in: string;
  last_verified_at: string;
  next_refresh_due_at: string;

  status: VerificationStatus;
  submitted_by: string | null;
  submitted_by_name?: string;
  submitted_by_code?: string;
  audited_by: string | null;
  audit_notes: string | null;
  revision_count?: number;
  last_resubmitted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FactoryContact {
  id: string;
  factory_id: string;
  purpose: ContactPurpose;
  full_name: string;
  designation: string | null;
  phone_e164: string;
  email: string | null;
  is_whatsapp_active: boolean;
  unlock_count_30d: number;
  created_at: string;
}

export interface MaskedFactoryContact {
  id: string;
  factory_id: string;
  purpose: ContactPurpose;
  full_name: string;
  designation: string | null;
  phone_display: string;
  email_display: string | null;
  is_whatsapp_active: boolean;
  unlock_count_30d: number;
  is_unlocked: boolean;
  in_cooldown: boolean;
}

export interface FactoryWithContacts extends Factory {
  contacts: MaskedFactoryContact[];
  evidence?: FactoryEvidence[];
}

export interface FactoryEvidence {
  id: string;
  factory_id: string;
  evidence_type: "gate_photo" | "floor_photo" | "visiting_card" | "certificate";
  storage_path: string;
  preview_url?: string;
  ocr_raw_text: string | null;
  captured_at: string;
}

export interface AgentPayout {
  id: string;
  agent_id: string;
  agent_name?: string;
  agent_code?: string;
  factory_id: string;
  factory_code?: string;
  factory_name?: string;
  payout_type?: PayoutType;
  inspection_id?: string | null;
  amount_bdt: number;
  status: "pending" | "batched" | "paid" | "held";
  phone_audit_required: boolean;
  phone_audit_status: "not_required" | "pending" | "passed" | "failed";
  phone_audit_notes?: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface CreditWallet {
  user_id: string;
  balance: number;
  subscription_tier: string;
  subscription_expires_at: string | null;
  updated_at: string;
}

export interface CreditTransaction {
  id: string;
  user_id: string;
  gateway: "sslcommerz" | "paddle" | "system_unlock" | "system_grant";
  reference_id: string | null;
  currency: "BDT" | "USD" | "CREDITS";
  amount: number;
  credits_delta: number;
  description: string;
  created_at: string;
}

export interface ContactUnlockRecord {
  id: string;
  user_id: string;
  factory_id: string;
  factory_code: string;
  factory_name: string;
  primary_sector: string;
  industrial_cluster: string;
  contact_id: string;
  purpose: ContactPurpose;
  full_name: string;
  designation: string | null;
  phone_e164: string;
  email: string | null;
  is_whatsapp_active: boolean;
  credits_spent: number;
  unlocked_at: string;
}

export interface WhatsAppRefreshLog {
  id: string;
  factory_id: string;
  factory_code?: string;
  factory_name?: string;
  contact_phone: string;
  wa_message_id: string | null;
  direction: "outbound" | "inbound";
  message_type: "template" | "text" | "audio";
  raw_content: string;
  ai_parsed_update: Record<string, unknown> | null;
  created_at: string;
}

export interface InspectionChecklistItem {
  key: string;
  label: string;
  result: "pass" | "flag" | "na";
  note?: string;
}

export interface InspectionReportPhoto {
  storage_path: string;
  preview_url?: string;
  caption?: string;
  captured_at: string;
}

export interface InspectionRequest {
  id: string;
  buyer_id: string;
  buyer_name?: string;
  buyer_company?: string | null;
  factory_id: string;
  factory_code?: string;
  factory_name?: string;
  factory_address?: string | null;
  factory_gps_lat?: number | null;
  factory_gps_lng?: number | null;
  industrial_cluster?: string;
  assigned_agent_id: string | null;
  assigned_agent_name?: string | null;
  assigned_agent_code?: string | null;
  amount_usd: number;
  payment_reference: string | null;
  preferred_window: string;
  checklist_notes: string | null;
  status: InspectionStatus;
  report_url: string | null;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  checkin_accuracy_m?: number | null;
  checkin_distance_m?: number | null;
  checked_in_at?: string | null;
  report_summary?: string | null;
  report_checklist?: InspectionChecklistItem[];
  report_photos?: InspectionReportPhoto[];
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RfqRequirements {
  sector: string | null;
  product_summary: string;
  target_quantity: string | null;
  target_moq: string | null;
  required_certifications: string[];
  target_markets: string[];
  material_specs: string[];
  lead_time_preference: string | null;
}

export interface RfqMatchResult {
  factory: FactoryWithContacts;
  similarity_score: number; // 0 to 100
  match_reasons: string[];
}

export type PermissionKey =
  | "administrator"
  | "admin.access"
  | "portal.preview"
  | "audits.view"
  | "audits.decide"
  | "factories.view"
  | "factories.edit"
  | "factories.delete"
  | "whatsapp.refresh"
  | "taxonomies.manage"
  | "inspections.view"
  | "inspections.manage"
  | "users.view"
  | "users.manage"
  | "roles.manage"
  | "payouts.view"
  | "payouts.audit_phone"
  | "payouts.release"
  | "billing.view"
  | "billing.adjust"
  | "settings.manage"
  | "audit_logs.view";

export interface RbacRole {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  color: string;
  position: number;
  permissions: PermissionKey[];
  is_system: boolean;
  member_count?: number;
  created_at: string;
  updated_at: string;
}

export interface UserRbacAssignment {
  user_id: string;
  role_id: string;
  assigned_by: string | null;
  assigned_at: string;
}

export interface RbacRoleMemberSummary {
  id: string;
  full_name: string;
  email?: string;
  role: UserRole;
  agent_code?: string | null;
  is_active: boolean;
  highest_role_position: number;
}

export interface RbacRoleWithMembers extends RbacRole {
  members: RbacRoleMemberSummary[];
}

export interface SessionAuthz {
  roles: RbacRole[];
  permissions: PermissionKey[];
  highestRolePosition: number;
  isSuperAdmin: boolean;
  canAccessAdmin: boolean;
}

export interface PlatformSettings {
  agent_payout_bdt: number;
  inspection_payout_bdt: number;
  vendor_spam_cap_30d: number;
  max_gps_accuracy_m: number;
  duplicate_radius_m: number;
  phone_audit_sample_pct: number;
  whatsapp_refresh_days: number;
  inspection_fee_usd: number;
  broker_risk_alert_threshold: number;
  updated_by: string | null;
  updated_at: string;
}

export interface AgentNavCounts {
  openInspections: number;
  actionNeededSubmissions: number;
  heldPayouts: number;
}

export interface AgentDashboardData {
  profile: Profile;
  todaySubmissions: number;
  monthSubmissions: number;
  dailyTarget: number;
  streakDays: number;
  approvalRatePct: number;
  statusCounts: {
    total: number;
    pending_audit: number;
    approved: number;
    rejected: number;
    flagged_broker: number;
    needs_refresh: number;
  };
  earnings: {
    pendingBdt: number;
    heldBdt: number;
    paidBdt: number;
    approvedVisits: number;
    completedInspections: number;
  };
  actionNeeded: {
    inspections: InspectionRequest[];
    revisions: Array<{
      id: string;
      factory_code: string;
      registered_name: string;
      industrial_cluster: string;
      status: VerificationStatus;
      audit_notes: string | null;
      updated_at: string;
    }>;
    heldPayouts: AgentPayout[];
  };
  recentSubmissions: Array<{
    id: string;
    factory_code: string;
    registered_name: string;
    primary_sector: string;
    industrial_cluster: string;
    status: VerificationStatus;
    broker_risk_score: number;
    created_at: string;
    updated_at: string;
  }>;
  rates: {
    agent_payout_bdt: number;
    inspection_payout_bdt: number;
    max_gps_accuracy_m: number;
    duplicate_radius_m: number;
  };
}

export interface NearbyFactoryItem {
  id: string;
  factory_code: string;
  registered_name: string;
  primary_sector: string;
  industrial_cluster: string;
  physical_address: string | null;
  status: VerificationStatus;
  gps_lat: number | null;
  gps_lng: number | null;
  last_verified_at: string;
  next_refresh_due_at: string;
  distance_m: number | null;
  needs_refresh_flag: boolean;
}

export interface OcrCardSuggestion {
  photo_type: "visiting_card" | "gate_photo";
  factory_name?: string;
  physical_address?: string;
  contact_name?: string;
  designation?: string;
  phone?: string;
  email?: string;
  website?: string;
  confidence: number;
  model: string;
  raw_note?: string;
}

export interface AgentRevisionFactory {
  id: string;
  factory_code: string;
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
  core_products: string;
  export_status: string;
  export_markets: string[];
  moq_lead_time: string;
  monthly_capacity: string;
  certifications: string[];
  machinery_observed: string;
  raw_materials: string;
  vendor_needs: string[];
  power_roof_profile: string;
  whatsapp_opt_in: "Yes" | "No";
  status: VerificationStatus;
  audit_notes: string | null;
  revision_count: number;
  commercial_contact: { name: string; designation: string; phone: string; email: string };
  procurement_contact: { name: string; designation: string; phone: string; email: string };
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string | null;
  target_label: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AdminNavCounts {
  pendingAudits: number;
  pendingTaxonomies: number;
  pendingPhoneCalls: number;
  openInspections: number;
  overdueRefreshes: number;
}

export interface AdminOverviewStats {
  factories: {
    total: number;
    approved: number;
    pending_audit: number;
    flagged_broker: number;
    rejected: number;
    needs_refresh: number;
    brokerBlockRatePct: number;
  };
  users: {
    total: number;
    active: number;
    suspended: number;
    admins: number;
    agents: number;
    vendors: number;
    buyers: number;
  };
  finance: {
    revenueBdt: number;
    revenueUsd: number;
    creditsIssued: number;
    creditsConsumed: number;
    pendingPayoutsBdt: number;
    pendingPayoutsCount: number;
    heldPayoutsBdt: number;
    paidPayoutsBdt: number;
    openInspectionsCount: number;
    inspectionsRevenueUsd: number;
  };
  queues: {
    pendingAudits: number;
    pendingTaxonomies: number;
    pendingPhoneCalls: number;
    openInspections: number;
    overdueRefreshes: number;
    cooldownContacts: number;
  };
  bySector: Array<{ label: string; count: number }>;
  byCluster: Array<{ label: string; count: number }>;
  readiness: {
    supabase: boolean;
    supabaseAdmin: boolean;
    gemini: boolean;
    whatsapp: boolean;
    sslcommerz: boolean;
    paddle: boolean;
    cronSecret: boolean;
    demoMode: boolean;
  };
  recentAuditLogs: AdminAuditLog[];
}

export interface AdminAgentStats {
  submitted: number;
  approved: number;
  flagged_broker: number;
  rejected: number;
  approval_rate_pct: number;
  paid_bdt: number;
  pending_bdt: number;
  inspections_assigned: number;
  inspections_completed: number;
}

export interface AdminUserRecord {
  id: string;
  full_name: string;
  email?: string;
  role: UserRole;
  company_name?: string | null;
  phone?: string | null;
  agent_code?: string | null;
  is_active: boolean;
  created_at: string;
  wallet_balance: number;
  subscription_tier: string;
  rbac_roles: Array<{
    id: string;
    slug: string;
    name: string;
    color: string;
    position: number;
  }>;
  highest_role_position: number;
  agent_stats?: AdminAgentStats;
}

export interface ActiveAgentOption {
  id: string;
  full_name: string;
  agent_code: string | null;
  phone: string | null;
}

export interface AdminBillingOverview {
  summary: {
    revenueBdt: number;
    revenueUsd: number;
    inspectionsRevenueUsd: number;
    creditsIssued: number;
    creditsConsumed: number;
    activeProSubscriptions: number;
    totalUnlocks: number;
    cooldownCappedCount: number;
  };
  wallets: AdminWalletRow[];
  transactions: AdminTransactionRow[];
  unlocks: AdminUnlockRow[];
  cooldownContacts: AdminCooldownContactRow[];
  spamCap30d: number;
}

export interface AdminWalletRow {
  user_id: string;
  full_name: string;
  email?: string;
  role: UserRole;
  company_name?: string | null;
  is_active: boolean;
  balance: number;
  subscription_tier: string;
  subscription_expires_at: string | null;
  updated_at: string;
}

export interface AdminTransactionRow extends CreditTransaction {
  user_name: string;
  user_role: UserRole;
}

export interface AdminUnlockRow extends ContactUnlockRecord {
  user_name: string;
  user_role: UserRole;
}

export interface AdminCooldownContactRow {
  id: string;
  factory_id: string;
  factory_code: string;
  factory_name: string;
  full_name: string;
  designation: string | null;
  purpose: ContactPurpose;
  unlock_count_30d: number;
}

export interface SessionInfo {
  user: Profile;
  wallet: CreditWallet | null;
  isDemoMode: boolean;
  authz: SessionAuthz;
}

export type TaxonomyCategory =
  | "entity_classification"
  | "sector"
  | "industrial_cluster"
  | "certification"
  | "vendor_need";

export type TaxonomyStatus = "pending" | "approved" | "rejected";

export interface TaxonomyOption {
  id: string;
  category: TaxonomyCategory;
  label: string;
  description: string | null;
  is_broker_risk: boolean;
  status: TaxonomyStatus;
  proposed_by: string | null;
  proposed_by_name?: string | null;
  proposed_by_code?: string | null;
  reviewed_by: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupedTaxonomies {
  entity_classifications: TaxonomyOption[];
  sectors: TaxonomyOption[];
  industrial_clusters: TaxonomyOption[];
  certifications: TaxonomyOption[];
  vendor_needs: TaxonomyOption[];
}

export const TAXONOMY_CATEGORY_LABELS: Record<
  TaxonomyCategory,
  { title: string; singular: string; placeholder: string }
> = {
  entity_classification: {
    title: "Entity Classifications",
    singular: "Entity Classification",
    placeholder: "e.g., Joint-Venture Export Factory",
  },
  sector: {
    title: "Primary Manufacturing Sectors",
    singular: "Manufacturing Sector",
    placeholder: "e.g., Technical Textiles & PPE",
  },
  industrial_cluster: {
    title: "Industrial Clusters / Zones",
    singular: "Industrial Cluster",
    placeholder: "e.g., Mirsarai BSMSN Economic Zone",
  },
  certification: {
    title: "Compliance Certifications",
    singular: "Certification",
    placeholder: "e.g., HIGG FEM Verified",
  },
  vendor_need: {
    title: "B2B Vendor Needs",
    singular: "Vendor Need",
    placeholder: "e.g., Compressed Air Audit",
  },
};

export const SECTORS = [
  "Knitwear & RMG",
  "Woven Denim & Trousers",
  "Plastics & Packaging",
  "Leather & Footwear",
  "Home Textiles",
  "Pharmaceuticals & API",
  "Light Engineering",
  "Jute & Eco-Bags",
  "Ceramics & Glass",
  "Agro-Processing",
] as const;

export const INDUSTRIAL_CLUSTERS = [
  "Gazipur (Konabari / Sreepur)",
  "Savar / Ashulia",
  "Narayanganj (Fatullah / BSCIC)",
  "BSCIC Tongi",
  "Hemayetpur Tannery Estate",
  "Chattogram EPZ",
  "Narsingdi (Madhabdi)",
  "Comilla EPZ",
  "Dhaka EPZ (DEPZ)",
  "Bhaluka Industrial Belt",
] as const;

export const ENTITY_CLASSIFICATIONS = [
  "Direct Manufacturer (Own Factory)",
  "Export-Oriented Vertical Mill",
  "OEM / Contract Manufacturer",
  "Sub-Contracting Workshop",
  "Trading / Buying House (Broker Risk)",
] as const;

export const CERTIFICATIONS = [
  "OEKO-TEX Standard 100",
  "BSCI / amfori",
  "WRAP",
  "GOTS Organic",
  "GRS Recycled",
  "SEDEX SMETA",
  "ISO 9001:2015",
  "ISO 14001",
  "LWG Gold Rated",
  "FSC Mix",
  "BRCGS Packaging",
  "LEED Gold/Platinum",
] as const;

export const VENDOR_NEEDS = [
  "Rooftop Solar EPC",
  "ERP / Production Software",
  "Industrial Machinery Upgrade",
  "Dyes & Specialty Chemicals",
  "Corrugated & Poly Packaging",
  "ETP / Water Treatment Plant",
  "Boiler & Steam Efficiency",
  "Forklift & Warehouse Racking",
  "Raw Yarn / Fabric Sourcing",
  "CCTV & Fire Safety Compliance",
] as const;

export const EXPORT_MARKETS = [
  "EU (Germany / Netherlands / France)",
  "USA",
  "UK",
  "Canada",
  "Australia",
  "Japan",
  "Middle East / GCC",
  "Domestic Only",
] as const;

export const DEMO_ACCOUNTS: Record<
  UserRole,
  { id: string; email: string; full_name: string; company_name: string; agent_code?: string; phone: string }
> = {
  agent: {
    id: "11111111-1111-4111-8111-111111111101",
    email: "agent@utpadonindex.com",
    full_name: "Tanvir Hossain",
    company_name: "UtpadonIndex Field Ops",
    agent_code: "UIX-AGT-04",
    phone: "+8801711223344",
  },
  admin: {
    id: "11111111-1111-4111-8111-111111111102",
    email: "admin@utpadonindex.com",
    full_name: "Nusrat Jahan",
    company_name: "UtpadonIndex Audit Desk",
    phone: "+8801711000001",
  },
  vendor: {
    id: "11111111-1111-4111-8111-111111111103",
    email: "vendor@solarbangla.com.bd",
    full_name: "Mahmudul Karim",
    company_name: "SolarBangla EPC Ltd.",
    phone: "+8801819556677",
  },
  buyer: {
    id: "11111111-1111-4111-8111-111111111104",
    email: "sourcing@nordicthread.eu",
    full_name: "Elena Lindholm",
    company_name: "NordicThread Apparel GmbH",
    phone: "+4915123456789",
  },
};
