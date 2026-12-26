import { isDemoModeEnabled, isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  demoCheckNearby,
  demoCreditWallet,
  demoGetUnlockedContacts,
  demoUnlockContact,
  getDemoStore,
  hydrateFactory,
} from "@/lib/demo/store";
import { buildEvidenceSvgDataUri } from "@/lib/demo/evidence-svg";
import { cosineSimilarity, deterministicEmbedding, generateEmbedding } from "@/lib/ai/embeddings";
import { runFactoryEnrichment } from "@/lib/ai/gemini";
import { AGENT_PAYOUT_PER_VISIT_BDT, VENDOR_SPAM_CAP_30D } from "@/lib/billing/credits";
import {
  DEFAULT_SEED_ROLES,
  PERMISSION_SET,
  SUPER_ADMIN_SLUG,
  isHexColor,
  slugifyRoleName,
} from "@/lib/rbac";
import type {
  ActiveAgentOption,
  AdminAgentStats,
  AdminAuditLog,
  AdminBillingOverview,
  AdminCooldownContactRow,
  AdminNavCounts,
  AdminOverviewStats,
  AdminTransactionRow,
  AdminUnlockRow,
  AdminUserRecord,
  AdminWalletRow,
  AgentDashboardData,
  AgentNavCounts,
  AgentPayout,
  AgentRevisionFactory,
  ContactPurpose,
  ContactUnlockRecord,
  CreditTransaction,
  CreditWallet,
  Factory,
  FactoryWithContacts,
  GroupedTaxonomies,
  InspectionChecklistItem,
  InspectionReportPhoto,
  InspectionRequest,
  InspectionStatus,
  NearbyFactoryItem,
  PayoutMethod,
  PermissionKey,
  PlatformSettings,
  Profile,
  RbacRole,
  RbacRoleWithMembers,
  RfqMatchResult,
  RfqRequirements,
  TaxonomyCategory,
  TaxonomyOption,
  UserRole,
  VerificationStatus,
  WhatsAppRefreshLog,
} from "@/types/domain";
import { maskEmail, maskPhone } from "@/lib/utils";

export interface FactoryFilterParams {
  q?: string;
  sector?: string;
  cluster?: string;
  certification?: string;
  vendorNeed?: string;
  exportMarket?: string;
  machinery?: string;
  rawMaterial?: string;
  status?: VerificationStatus | "all";
  includeEvidence?: boolean;
}

export async function listFactories(
  filters: FactoryFilterParams,
  viewer: { userId: string | null; role: Profile["role"] | "public" }
): Promise<FactoryWithContacts[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    let query = supabase.from("factories").select("*").order("created_at", { ascending: false });

    if (viewer.role !== "admin") {
      query = query.eq("status", "approved");
    } else if (filters.status && filters.status !== "all") {
      query = query.eq("status", filters.status);
    }

    if (filters.sector) query = query.eq("primary_sector", filters.sector);
    if (filters.cluster) query = query.eq("industrial_cluster", filters.cluster);
    if (filters.certification) query = query.contains("certifications", [filters.certification]);
    if (filters.vendorNeed) query = query.contains("vendor_needs", [filters.vendorNeed]);
    if (filters.exportMarket) query = query.contains("export_markets", [filters.exportMarket]);
    if (filters.q) {
      query = query.or(
        `registered_name.ilike.%${filters.q}%,core_products.ilike.%${filters.q}%,factory_code.ilike.%${filters.q}%,machinery_observed.ilike.%${filters.q}%`
      );
    }

    const { data: rows } = await query;
    const factories = (rows ?? []) as Factory[];

    const factoryIds = factories.map((f) => f.id);
    if (factoryIds.length === 0) return [];

    const { data: allContacts } = await supabase
      .from("factory_contacts")
      .select("*")
      .in("factory_id", factoryIds);

    const { data: unlocks } = viewer.userId
      ? await supabase.from("contact_unlocks").select("contact_id").eq("user_id", viewer.userId)
      : { data: [] as Array<{ contact_id: string }> };

    const unlockedSet = new Set((unlocks ?? []).map((u) => u.contact_id));

    let evidenceMap = new Map<string, FactoryWithContacts["evidence"]>();
    if (filters.includeEvidence) {
      const { data: evRows } = await supabase
        .from("factory_evidence")
        .select("*")
        .in("factory_id", factoryIds);
      for (const ev of evRows ?? []) {
        const objectPath = String(ev.storage_path || "").replace(/^uix-evidence-raw\//, "");
        let previewUrl: string | undefined;
        if (objectPath) {
          const { data: signed } = await supabase.storage
            .from("uix-evidence-raw")
            .createSignedUrl(objectPath, 3600);
          previewUrl = signed?.signedUrl;
        }
        const arr = evidenceMap.get(ev.factory_id) ?? [];
        arr.push({ ...ev, preview_url: previewUrl });
        evidenceMap.set(ev.factory_id, arr);
      }
    }

    const submitterMap = new Map<string, { full_name: string; agent_code: string | null }>();
    if (viewer.role === "admin") {
      const submitterIds = Array.from(
        new Set(factories.map((f) => f.submitted_by).filter((x): x is string => Boolean(x)))
      );
      if (submitterIds.length > 0) {
        const { data: submitters } = await supabase
          .from("profiles")
          .select("id, full_name, agent_code")
          .in("id", submitterIds);
        for (const s of submitters ?? []) {
          submitterMap.set(s.id, { full_name: s.full_name, agent_code: s.agent_code });
        }
      }
    }

    return factories.map((f) => {
      const rawContacts = (allContacts ?? []).filter((c) => c.factory_id === f.id);
      const scoped =
        viewer.role === "vendor"
          ? rawContacts.filter((c) => c.purpose === "procurement_vendor")
          : viewer.role === "buyer"
          ? rawContacts.filter((c) => c.purpose === "commercial_export")
          : viewer.role === "admin"
          ? rawContacts
          : rawContacts.slice(0, 1);

      const submitter = f.submitted_by ? submitterMap.get(f.submitted_by) : undefined;

      return {
        ...f,
        submitted_by_name: submitter?.full_name ?? f.submitted_by_name,
        submitted_by_code: submitter?.agent_code ?? f.submitted_by_code,
        contacts: scoped.map((c) => {
          const isUnlocked = viewer.role === "admin" || unlockedSet.has(c.id);
          const inCooldown =
            c.purpose === "procurement_vendor" && c.unlock_count_30d >= VENDOR_SPAM_CAP_30D;
          return {
            id: c.id,
            factory_id: c.factory_id,
            purpose: c.purpose,
            full_name: isUnlocked ? c.full_name : c.designation || "Verified Manager",
            designation: c.designation,
            phone_display: isUnlocked ? c.phone_e164 : maskPhone(c.phone_e164),
            email_display: isUnlocked ? c.email : maskEmail(c.email),
            is_whatsapp_active: c.is_whatsapp_active,
            unlock_count_30d: c.unlock_count_30d,
            is_unlocked: isUnlocked,
            in_cooldown: inCooldown && !isUnlocked,
          };
        }),
        evidence: evidenceMap.get(f.id),
      };
    });
  }

  if (!isDemoModeEnabled()) {
    return [];
  }

  // Demo Mode
  const store = getDemoStore();
  let items = store.factories.slice();

  if (viewer.role !== "admin") {
    items = items.filter((f) => f.status === "approved");
  } else if (filters.status && filters.status !== "all") {
    items = items.filter((f) => f.status === filters.status);
  }

  if (filters.sector) items = items.filter((f) => f.primary_sector === filters.sector);
  if (filters.cluster) items = items.filter((f) => f.industrial_cluster === filters.cluster);
  if (filters.certification) {
    items = items.filter((f) => f.certifications.includes(filters.certification!));
  }
  if (filters.vendorNeed) {
    items = items.filter((f) => f.vendor_needs.includes(filters.vendorNeed!));
  }
  if (filters.exportMarket) {
    items = items.filter((f) => f.export_markets.includes(filters.exportMarket!));
  }
  if (filters.machinery) {
    const m = filters.machinery.toLowerCase();
    items = items.filter((f) => (f.machinery_observed ?? "").toLowerCase().includes(m));
  }
  if (filters.rawMaterial) {
    const rm = filters.rawMaterial.toLowerCase();
    items = items.filter((f) => (f.raw_materials ?? "").toLowerCase().includes(rm));
  }
  if (filters.q) {
    const q = filters.q.toLowerCase().trim();
    items = items.filter((f) =>
      [
        f.factory_code,
        f.registered_name,
        f.core_products,
        f.primary_sector,
        f.industrial_cluster,
        f.machinery_observed ?? "",
        f.raw_materials ?? "",
        f.power_roof_profile ?? "",
        f.certifications.join(" "),
        f.vendor_needs.join(" "),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  return items
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((f) => hydrateFactory(store, f, viewer.userId, viewer.role, Boolean(filters.includeEvidence)));
}

export async function checkNearbyDuplicate(lat: number, lng: number, radiusM = 50) {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("check_nearby_factories", {
      p_lat: lat,
      p_lng: lng,
      p_radius_m: radiusM,
    });
    if (!error && Array.isArray(data)) return data;
  }
  if (!isDemoModeEnabled()) {
    return [];
  }
  return demoCheckNearby(lat, lng, radiusM);
}

export interface SubmitFactoryInput {
  registered_name: string;
  entity_classification: string;
  primary_sector: string;
  industrial_cluster: string;
  physical_address: string;
  workforce_size: string;
  website_or_fb?: string;
  gps_lat: number;
  gps_lng: number;
  gps_accuracy_m: number;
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
  commercial_contact: { name: string; designation: string; phone: string; email?: string };
  procurement_contact: { name: string; designation: string; phone: string; email?: string };
  evidence_paths: Array<{ evidence_type: "gate_photo" | "floor_photo" | "visiting_card" | "certificate"; storage_path: string }>;
  submitted_by: Profile;
}

export async function createSubmittedFactory(input: SubmitFactoryInput): Promise<Factory> {
  const settings = await getPlatformSettings();
  const now = new Date().toISOString();
  const refreshDue = new Date(Date.now() + settings.whatsapp_refresh_days * 86400 * 1000).toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: codeData } = await supabase.rpc("generate_factory_code");
    const factoryCode = (codeData as string) || `UIX-${String(Date.now()).slice(-5)}`;

    const { data: created, error } = await supabase
      .from("factories")
      .insert({
        factory_code: factoryCode,
        registered_name: input.registered_name,
        entity_classification: input.entity_classification,
        primary_sector: input.primary_sector,
        industrial_cluster: input.industrial_cluster,
        physical_address: input.physical_address,
        workforce_size: input.workforce_size,
        website_or_fb: input.website_or_fb || null,
        gps_lat: input.gps_lat,
        gps_lng: input.gps_lng,
        gps_accuracy_m: Math.round(input.gps_accuracy_m),
        core_products: input.core_products,
        export_status: input.export_status,
        export_markets: input.export_markets,
        moq_lead_time: input.moq_lead_time,
        monthly_capacity: input.monthly_capacity,
        certifications: input.certifications,
        machinery_observed: input.machinery_observed || null,
        raw_materials: input.raw_materials || null,
        vendor_needs: input.vendor_needs,
        power_roof_profile: input.power_roof_profile || null,
        whatsapp_opt_in: input.whatsapp_opt_in,
        last_verified_at: now,
        next_refresh_due_at: refreshDue,
        status: "pending_audit",
        submitted_by: input.submitted_by.id,
      })
      .select()
      .single();

    if (error || !created) throw new Error(error?.message || "Failed to save factory.");

    await supabase.from("factory_contacts").insert([
      {
        factory_id: created.id,
        purpose: "commercial_export",
        full_name: input.commercial_contact.name,
        designation: input.commercial_contact.designation,
        phone_e164: input.commercial_contact.phone,
        email: input.commercial_contact.email || null,
      },
      {
        factory_id: created.id,
        purpose: "procurement_vendor",
        full_name: input.procurement_contact.name,
        designation: input.procurement_contact.designation,
        phone_e164: input.procurement_contact.phone,
        email: input.procurement_contact.email || null,
      },
    ]);

    if (input.evidence_paths.length > 0) {
      await supabase.from("factory_evidence").insert(
        input.evidence_paths.map((ev) => ({
          factory_id: created.id,
          evidence_type: ev.evidence_type,
          storage_path: ev.storage_path,
        }))
      );
    }

    return created as Factory;
  }

  if (!isDemoModeEnabled()) {
    throw new Error("Supabase database is not configured. Add Supabase credentials to .env.local.");
  }

  // Demo Mode
  const store = getDemoStore();
  store.sequence += 1;
  const code = `UIX-${String(store.sequence).padStart(5, "0")}`;
  const id = `fac-${String(store.sequence).padStart(5, "0")}`;

  const factory: Factory = {
    id,
    factory_code: code,
    registered_name: input.registered_name,
    entity_classification: input.entity_classification,
    primary_sector: input.primary_sector,
    industrial_cluster: input.industrial_cluster,
    physical_address: input.physical_address,
    workforce_size: input.workforce_size,
    website_or_fb: input.website_or_fb || null,
    gps_lat: input.gps_lat,
    gps_lng: input.gps_lng,
    gps_accuracy_m: Math.round(input.gps_accuracy_m),
    core_products: input.core_products,
    export_status: input.export_status,
    export_markets: input.export_markets,
    moq_lead_time: input.moq_lead_time,
    monthly_capacity: input.monthly_capacity,
    certifications: input.certifications,
    machinery_observed: input.machinery_observed || null,
    raw_materials: input.raw_materials || null,
    vendor_needs: input.vendor_needs,
    power_roof_profile: input.power_roof_profile || null,
    broker_risk_score: 0.0,
    ai_extracted_json: {},
    embedding: deterministicEmbedding(
      `${input.registered_name} ${input.primary_sector} ${input.core_products} ${input.certifications.join(" ")}`
    ),
    whatsapp_opt_in: input.whatsapp_opt_in,
    last_verified_at: now,
    next_refresh_due_at: refreshDue,
    status: "pending_audit",
    submitted_by: input.submitted_by.id,
    submitted_by_name: input.submitted_by.full_name,
    submitted_by_code: input.submitted_by.agent_code ?? "UIX-AGT-04",
    audited_by: null,
    audit_notes: null,
    created_at: now,
    updated_at: now,
  };

  store.factories.unshift(factory);
  store.contacts.push(
    {
      id: `cnt-exp-${code.toLowerCase()}`,
      factory_id: id,
      purpose: "commercial_export",
      full_name: input.commercial_contact.name,
      designation: input.commercial_contact.designation,
      phone_e164: input.commercial_contact.phone,
      email: input.commercial_contact.email || null,
      is_whatsapp_active: true,
      unlock_count_30d: 0,
      created_at: now,
    },
    {
      id: `cnt-proc-${code.toLowerCase()}`,
      factory_id: id,
      purpose: "procurement_vendor",
      full_name: input.procurement_contact.name,
      designation: input.procurement_contact.designation,
      phone_e164: input.procurement_contact.phone,
      email: input.procurement_contact.email || null,
      is_whatsapp_active: true,
      unlock_count_30d: 0,
      created_at: now,
    }
  );

  for (const ev of input.evidence_paths) {
    store.evidence.push({
      id: `ev-${code.toLowerCase()}-${ev.evidence_type}-${Date.now()}`,
      factory_id: id,
      evidence_type: ev.evidence_type,
      storage_path: ev.storage_path,
      preview_url: buildEvidenceSvgDataUri({
        factoryCode: code,
        factoryName: input.registered_name,
        evidenceType: ev.evidence_type,
        gpsLat: input.gps_lat,
        gpsLng: input.gps_lng,
        accuracyM: Math.round(input.gps_accuracy_m),
        agentCode: input.submitted_by.agent_code ?? "UIX-AGT-04",
        capturedAt: now,
        accentNote: `${input.commercial_contact.name} • ${input.commercial_contact.phone}`,
      }),
      ocr_raw_text: null,
      captured_at: now,
    });
  }

  return factory;
}

export async function enrichFactoryById(factoryId: string): Promise<Factory | null> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: f } = await supabase.from("factories").select("*").eq("id", factoryId).single();
    if (!f) return null;

    const { data: ev } = await supabase
      .from("factory_evidence")
      .select("ocr_raw_text")
      .eq("factory_id", factoryId);

    const enrichment = await runFactoryEnrichment(
      f as Factory,
      (ev ?? []).map((e) => e.ocr_raw_text).filter(Boolean) as string[]
    );
    const embedding = await generateEmbedding(
      `${f.registered_name} ${f.primary_sector} ${f.industrial_cluster} ${f.core_products} ${(f.certifications ?? []).join(" ")} ${(f.export_markets ?? []).join(" ")} ${f.machinery_observed ?? ""}`
    );

    const { data: updated } = await supabase
      .from("factories")
      .update({
        broker_risk_score: enrichment.broker_risk_score,
        ai_extracted_json: enrichment.ai_extracted_json,
        embedding,
        updated_at: new Date().toISOString(),
      })
      .eq("id", factoryId)
      .select()
      .single();

    return (updated as Factory) ?? null;
  }

  if (!isDemoModeEnabled()) {
    return null;
  }

  const store = getDemoStore();
  const factory = store.factories.find((f) => f.id === factoryId);
  if (!factory) return null;

  const evTexts = store.evidence
    .filter((e) => e.factory_id === factoryId && e.ocr_raw_text)
    .map((e) => e.ocr_raw_text!);

  const enrichment = await runFactoryEnrichment(factory, evTexts);
  const embedding = await generateEmbedding(
    `${factory.registered_name} ${factory.primary_sector} ${factory.industrial_cluster} ${factory.core_products} ${factory.certifications.join(" ")} ${factory.export_markets.join(" ")} ${factory.machinery_observed ?? ""}`
  );

  factory.broker_risk_score = enrichment.broker_risk_score;
  factory.ai_extracted_json = enrichment.ai_extracted_json;
  factory.embedding = embedding;
  factory.updated_at = new Date().toISOString();
  return factory;
}

export async function auditFactoryDecision(params: {
  factoryId: string;
  action: "approve" | "reject" | "flag_broker";
  auditNotes: string;
  adminId: string;
}) {
  const settings = await getPlatformSettings();
  const refreshMs = settings.whatsapp_refresh_days * 86400 * 1000;
  const newStatus: VerificationStatus =
    params.action === "approve"
      ? "approved"
      : params.action === "flag_broker"
      ? "flagged_broker"
      : "rejected";

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: updated, error } = await supabase
      .from("factories")
      .update({
        status: newStatus,
        audited_by: params.adminId,
        audit_notes: params.auditNotes,
        last_verified_at: new Date().toISOString(),
        next_refresh_due_at: new Date(Date.now() + refreshMs).toISOString(),
      })
      .eq("id", params.factoryId)
      .select()
      .single();

    if (error || !updated) throw new Error(error?.message || "Audit update failed.");

    if (params.action === "approve" && updated.submitted_by) {
      const { data: existingPayout } = await supabase
        .from("agent_payouts")
        .select("id")
        .eq("factory_id", updated.id)
        .eq("payout_type", "factory_visit")
        .maybeSingle();

      if (!existingPayout) {
        const phoneAuditRequired = Math.random() < settings.phone_audit_sample_pct / 100;
        await supabase.from("agent_payouts").insert({
          agent_id: updated.submitted_by,
          factory_id: updated.id,
          payout_type: "factory_visit",
          amount_bdt: settings.agent_payout_bdt,
          status: "pending",
          phone_audit_required: phoneAuditRequired,
          phone_audit_status: phoneAuditRequired ? "pending" : "not_required",
        });
      }
    }
    return updated as Factory;
  }

  if (!isDemoModeEnabled()) {
    throw new Error("Supabase database is not configured.");
  }

  const store = getDemoStore();
  const factory = store.factories.find((f) => f.id === params.factoryId);
  if (!factory) throw new Error("Factory not found.");

  factory.status = newStatus;
  factory.audited_by = params.adminId;
  factory.audit_notes = params.auditNotes;
  factory.updated_at = new Date().toISOString();

  if (params.action === "approve" && factory.submitted_by) {
    factory.last_verified_at = new Date().toISOString();
    factory.next_refresh_due_at = new Date(Date.now() + refreshMs).toISOString();

    const existsPayout = store.payouts.some(
      (p) => p.factory_id === factory.id && (p.payout_type ?? "factory_visit") === "factory_visit"
    );
    if (!existsPayout) {
      const approvedCount = store.payouts.length + 1;
      const sampleStep =
        settings.phone_audit_sample_pct > 0
          ? Math.max(1, Math.round(100 / settings.phone_audit_sample_pct))
          : 0;
      const phoneAuditRequired = sampleStep > 0 && approvedCount % sampleStep === 0;
      const agent = store.profiles.find((p) => p.id === factory.submitted_by);
      store.payouts.unshift({
        id: `pay-${factory.factory_code.toLowerCase()}`,
        agent_id: factory.submitted_by,
        agent_name: agent?.full_name ?? "Tanvir Hossain",
        agent_code: agent?.agent_code ?? "UIX-AGT-04",
        factory_id: factory.id,
        factory_code: factory.factory_code,
        factory_name: factory.registered_name,
        payout_type: "factory_visit",
        inspection_id: null,
        amount_bdt: settings.agent_payout_bdt,
        status: "pending",
        phone_audit_required: phoneAuditRequired,
        phone_audit_status: phoneAuditRequired ? "pending" : "not_required",
        paid_at: null,
        created_at: new Date().toISOString(),
      });
    }
  }

  return factory;
}

export async function unlockContactAtomic(params: {
  userId: string;
  userRole: Profile["role"];
  contactId: string;
}) {
  const requiredPurpose: ContactPurpose =
    params.userRole === "vendor" ? "procurement_vendor" : "commercial_export";
  const enforceSpamCap = params.userRole === "vendor";

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("unlock_factory_contact", {
      p_user_id: params.userId,
      p_contact_id: params.contactId,
      p_require_purpose: requiredPurpose,
      p_enforce_spam_cap: enforceSpamCap,
    });
    if (error) return { ok: false as const, error: "RPC_ERROR", message: error.message };
    return data;
  }

  if (!isDemoModeEnabled()) {
    return { ok: false as const, error: "SUPABASE_NOT_CONFIGURED", message: "Database is not configured." };
  }

  return demoUnlockContact({
    userId: params.userId,
    contactId: params.contactId,
    requiredPurpose,
    enforceSpamCap,
  });
}

export async function matchFactoriesByRfq(
  requirements: RfqRequirements,
  rawQueryText: string,
  viewer: { userId: string | null; role: Profile["role"] | "public" }
): Promise<RfqMatchResult[]> {
  const queryEmbedding = await generateEmbedding(
    `${requirements.sector ?? ""} ${requirements.product_summary} ${requirements.material_specs.join(" ")} ${requirements.required_certifications.join(" ")} ${requirements.target_markets.join(" ")} ${rawQueryText}`
  );

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: matched } = await supabase.rpc("match_factories_by_rfq", {
      p_embedding: queryEmbedding,
      p_sector: requirements.sector,
      p_certifications: requirements.required_certifications,
      p_match_count: 10,
    });

    const ids = ((matched ?? []) as Array<{ id: string; similarity: number }>).map((m) => m.id);
    if (ids.length > 0) {
      const factories = await listFactories({ status: "approved" }, viewer);
      const map = new Map(factories.map((f) => [f.id, f]));
      return ((matched ?? []) as Array<{ id: string; similarity: number }>)
        .map((m) => {
          const factory = map.get(m.id);
          if (!factory) return null;
          return {
            factory,
            similarity_score: Math.min(99, Math.max(40, Math.round(m.similarity * 100))),
            match_reasons: buildMatchReasons(factory, requirements),
          };
        })
        .filter((x): x is RfqMatchResult => x !== null);
    }
  }

  if (!isDemoModeEnabled()) {
    return [];
  }

  // Hybrid SQL-style + cosine similarity ranking in Demo Mode
  const store = getDemoStore();
  const approved = store.factories.filter((f) => f.status === "approved");

  const scored = approved
    .map((f) => {
      const vec =
        f.embedding ??
        deterministicEmbedding(
          `${f.registered_name} ${f.primary_sector} ${f.core_products} ${f.certifications.join(" ")}`
        );
      let score = cosineSimilarity(queryEmbedding, vec) * 65;

      if (requirements.sector && f.primary_sector === requirements.sector) {
        score += 24;
      }
      const certHits = requirements.required_certifications.filter((c) =>
        f.certifications.some((fc) => fc.toLowerCase().includes(c.toLowerCase().split(" ")[0]))
      );
      score += Math.min(18, certHits.length * 9);

      const marketHits = requirements.target_markets.filter((m) =>
        f.export_markets.some((fm) => fm.toLowerCase().includes(m.toLowerCase().split(" ")[0]))
      );
      score += Math.min(10, marketHits.length * 5);

      const lowerProducts = f.core_products.toLowerCase();
      const matHits = requirements.material_specs.filter((m) => lowerProducts.includes(m.toLowerCase()));
      score += Math.min(12, matHits.length * 4);

      if (f.broker_risk_score < 0.15) score += 6;

      const finalScore = Math.min(98, Math.max(38, Math.round(score)));
      const hydrated = hydrateFactory(store, f, viewer.userId, viewer.role, false);

      return {
        factory: hydrated,
        similarity_score: finalScore,
        match_reasons: buildMatchReasons(hydrated, requirements),
      };
    })
    .sort((a, b) => b.similarity_score - a.similarity_score)
    .slice(0, 10);

  return scored;
}

function buildMatchReasons(factory: FactoryWithContacts, req: RfqRequirements): string[] {
  const reasons: string[] = [];
  if (req.sector && factory.primary_sector === req.sector) {
    reasons.push(`Direct sector match: ${factory.primary_sector}`);
  }
  const certHits = req.required_certifications.filter((c) =>
    factory.certifications.some((fc) => fc.toLowerCase().includes(c.toLowerCase().split(" ")[0]))
  );
  if (certHits.length > 0) {
    reasons.push(`Verified compliance: ${certHits.join(", ")}`);
  }
  const marketHits = req.target_markets.filter((m) =>
    factory.export_markets.some((fm) => fm.toLowerCase().includes(m.toLowerCase().split(" ")[0]))
  );
  if (marketHits.length > 0) {
    reasons.push(`Active export corridor: ${marketHits.join(", ")}`);
  }
  if (factory.broker_risk_score < 0.15) {
    reasons.push(`Low broker risk (${factory.broker_risk_score.toFixed(2)}) — asset-owning plant`);
  }
  if (reasons.length === 0) {
    reasons.push(`Semantic product alignment with ${factory.industrial_cluster}`);
  }
  return reasons;
}

export async function listPayouts(agentId?: string): Promise<AgentPayout[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    let q = supabase
      .from("agent_payouts")
      .select("*, factories(factory_code, registered_name), profiles(full_name, agent_code)")
      .order("created_at", { ascending: false });
    if (agentId) q = q.eq("agent_id", agentId);
    const { data } = await q;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const f = row.factories as { factory_code?: string; registered_name?: string } | null;
      const p = row.profiles as { full_name?: string; agent_code?: string | null } | null;
      return {
        ...(row as unknown as AgentPayout),
        factory_code: f?.factory_code,
        factory_name: f?.registered_name,
        agent_name: p?.full_name,
        agent_code: p?.agent_code ?? undefined,
      };
    });
  }
  if (!isDemoModeEnabled()) return [];
  const store = getDemoStore();
  return agentId ? store.payouts.filter((p) => p.agent_id === agentId) : store.payouts;
}

export async function listUnlockedContacts(userId: string): Promise<ContactUnlockRecord[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data } = await supabase
      .from("contact_unlocks")
      .select("*, factories(factory_code, registered_name, primary_sector, industrial_cluster), factory_contacts(purpose, full_name, designation, phone_e164, email, is_whatsapp_active)")
      .eq("user_id", userId)
      .order("unlocked_at", { ascending: false });

    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const f = row.factories as Record<string, string>;
      const c = row.factory_contacts as Record<string, string | boolean | null>;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        factory_id: String(row.factory_id),
        factory_code: f?.factory_code ?? "",
        factory_name: f?.registered_name ?? "",
        primary_sector: f?.primary_sector ?? "",
        industrial_cluster: f?.industrial_cluster ?? "",
        contact_id: String(row.contact_id),
        purpose: c?.purpose as ContactPurpose,
        full_name: String(c?.full_name ?? ""),
        designation: (c?.designation as string) ?? null,
        phone_e164: String(c?.phone_e164 ?? ""),
        email: (c?.email as string) ?? null,
        is_whatsapp_active: Boolean(c?.is_whatsapp_active),
        credits_spent: Number(row.credits_spent ?? 1),
        unlocked_at: String(row.unlocked_at),
      };
    });
  }
  if (!isDemoModeEnabled()) return [];
  return demoGetUnlockedContacts(userId);
}

export async function getWalletAndTransactions(
  userId: string
): Promise<{ wallet: CreditWallet; transactions: CreditTransaction[] }> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [{ data: wallet }, { data: transactions }] = await Promise.all([
      supabase.from("credit_wallets").select("*").eq("user_id", userId).maybeSingle(),
      supabase
        .from("credit_transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);
    return {
      wallet: (wallet as CreditWallet) ?? {
        user_id: userId,
        balance: 0,
        subscription_tier: "free",
        subscription_expires_at: null,
        updated_at: new Date().toISOString(),
      },
      transactions: (transactions ?? []) as CreditTransaction[],
    };
  }

  if (!isDemoModeEnabled()) {
    return {
      wallet: {
        user_id: userId,
        balance: 0,
        subscription_tier: "free",
        subscription_expires_at: null,
        updated_at: new Date().toISOString(),
      },
      transactions: [],
    };
  }

  const store = getDemoStore();
  const wallet = store.wallets.find((w) => w.user_id === userId) ?? {
    user_id: userId,
    balance: 0,
    subscription_tier: "free",
    subscription_expires_at: null,
    updated_at: new Date().toISOString(),
  };
  const transactions = store.transactions.filter((t) => t.user_id === userId);
  return { wallet, transactions };
}

export async function applyCreditTopUp(params: {
  userId: string;
  credits: number;
  tier: string | null;
  gateway: CreditTransaction["gateway"];
  referenceId: string;
  currency: CreditTransaction["currency"];
  amount: number;
  description: string;
}) {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data } = await supabase.rpc("credit_user_wallet", {
      p_user_id: params.userId,
      p_credits: params.credits,
      p_tier: params.tier,
      p_expires_at: params.tier ? new Date(Date.now() + 30 * 86400 * 1000).toISOString() : null,
      p_gateway: params.gateway,
      p_reference: params.referenceId,
      p_amount: params.amount,
      p_currency: params.currency,
      p_description: params.description,
    });
    return data;
  }
  if (!isDemoModeEnabled()) {
    return { ok: false, message: "Database is not configured." };
  }
  return demoCreditWallet(params);
}

export async function listWhatsAppLogs(): Promise<WhatsAppRefreshLog[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data } = await supabase
      .from("whatsapp_refresh_logs")
      .select("*, factories(factory_code, registered_name)")
      .order("created_at", { ascending: false })
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const f = row.factories as { factory_code?: string; registered_name?: string } | null;
      return {
        ...(row as unknown as WhatsAppRefreshLog),
        factory_code: f?.factory_code,
        factory_name: f?.registered_name,
      };
    });
  }
  if (!isDemoModeEnabled()) return [];
  return getDemoStore().whatsappLogs;
}

export async function listInspections(buyerId?: string): Promise<InspectionRequest[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    let q = supabase
      .from("inspection_requests")
      .select("*, factories(factory_code, registered_name, industrial_cluster, physical_address, gps_lat, gps_lng)")
      .order("created_at", { ascending: false });
    if (buyerId) q = q.eq("buyer_id", buyerId);
    const { data } = await q;
    const rows = (data ?? []) as Array<Record<string, unknown>>;

    const profileIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.buyer_id, r.assigned_agent_id])
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    );
    const profileMap = new Map<
      string,
      { full_name: string; company_name: string | null; agent_code: string | null }
    >();
    if (profileIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, company_name, agent_code")
        .in("id", profileIds);
      for (const p of profs ?? []) {
        profileMap.set(p.id, {
          full_name: p.full_name,
          company_name: p.company_name ?? null,
          agent_code: p.agent_code ?? null,
        });
      }
    }

    const results: InspectionRequest[] = [];
    for (const row of rows) {
      const f = row.factories as {
        factory_code?: string;
        registered_name?: string;
        industrial_cluster?: string;
        physical_address?: string | null;
        gps_lat?: number | null;
        gps_lng?: number | null;
      } | null;
      const buyer = typeof row.buyer_id === "string" ? profileMap.get(row.buyer_id) : undefined;
      const agent =
        typeof row.assigned_agent_id === "string"
          ? profileMap.get(row.assigned_agent_id)
          : undefined;
      const rawPhotos = Array.isArray(row.report_photos)
        ? (row.report_photos as InspectionReportPhoto[])
        : [];
      const reportPhotos: InspectionReportPhoto[] = [];
      for (const photo of rawPhotos) {
        const objectPath = String(photo.storage_path || "").replace(/^uix-evidence-raw\//, "");
        let previewUrl = photo.preview_url;
        if (!previewUrl && objectPath) {
          const { data: signed } = await supabase.storage
            .from("uix-evidence-raw")
            .createSignedUrl(objectPath, 3600);
          previewUrl = signed?.signedUrl;
        }
        reportPhotos.push({ ...photo, preview_url: previewUrl });
      }
      results.push({
        ...(row as unknown as InspectionRequest),
        buyer_name: buyer?.full_name,
        buyer_company: buyer?.company_name ?? null,
        assigned_agent_name: agent?.full_name ?? null,
        assigned_agent_code: agent?.agent_code ?? null,
        factory_code: f?.factory_code,
        factory_name: f?.registered_name,
        factory_address: f?.physical_address ?? null,
        factory_gps_lat: f?.gps_lat ?? null,
        factory_gps_lng: f?.gps_lng ?? null,
        industrial_cluster: f?.industrial_cluster,
        report_checklist: Array.isArray(row.report_checklist)
          ? (row.report_checklist as InspectionChecklistItem[])
          : [],
        report_photos: reportPhotos,
      });
    }
    return results;
  }
  if (!isDemoModeEnabled()) return [];
  const store = getDemoStore();
  const base = buyerId ? store.inspections.filter((i) => i.buyer_id === buyerId) : store.inspections;
  return base.map((ins) => {
    const buyer = store.profiles.find((p) => p.id === ins.buyer_id);
    const agent = ins.assigned_agent_id
      ? store.profiles.find((p) => p.id === ins.assigned_agent_id)
      : undefined;
    const factory = store.factories.find((f) => f.id === ins.factory_id);
    return {
      ...ins,
      buyer_name: buyer?.full_name ?? ins.buyer_name,
      buyer_company: buyer?.company_name ?? ins.buyer_company ?? null,
      assigned_agent_name: agent?.full_name ?? ins.assigned_agent_name ?? null,
      assigned_agent_code: agent?.agent_code ?? ins.assigned_agent_code ?? null,
      factory_code: factory?.factory_code ?? ins.factory_code,
      factory_name: factory?.registered_name ?? ins.factory_name,
      factory_address: factory?.physical_address ?? ins.factory_address ?? null,
      factory_gps_lat: factory?.gps_lat ?? ins.factory_gps_lat ?? null,
      factory_gps_lng: factory?.gps_lng ?? ins.factory_gps_lng ?? null,
      industrial_cluster: factory?.industrial_cluster ?? ins.industrial_cluster,
      report_checklist: ins.report_checklist ?? [],
      report_photos: ins.report_photos ?? [],
    };
  });
}

export async function createInspectionRequest(params: {
  buyer: Profile;
  factoryId: string;
  preferredWindow: string;
  checklistNotes: string;
  paymentReference: string;
}): Promise<InspectionRequest> {
  const now = new Date().toISOString();
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("inspection_requests")
      .insert({
        buyer_id: params.buyer.id,
        factory_id: params.factoryId,
        amount_usd: 199,
        payment_reference: params.paymentReference,
        preferred_window: params.preferredWindow,
        checklist_notes: params.checklistNotes,
        status: "requested",
      })
      .select()
      .single();
    if (error || !data) throw new Error(error?.message || "Failed to create inspection.");
    return data as InspectionRequest;
  }

  if (!isDemoModeEnabled()) {
    throw new Error("Supabase database is not configured.");
  }

  const store = getDemoStore();
  const factory = store.factories.find((f) => f.id === params.factoryId);
  const record: InspectionRequest = {
    id: `insp-${Date.now()}`,
    buyer_id: params.buyer.id,
    buyer_name: params.buyer.full_name,
    factory_id: params.factoryId,
    factory_code: factory?.factory_code,
    factory_name: factory?.registered_name,
    industrial_cluster: factory?.industrial_cluster,
    assigned_agent_id: null,
    amount_usd: 199,
    payment_reference: params.paymentReference,
    preferred_window: params.preferredWindow,
    checklist_notes: params.checklistNotes,
    status: "requested",
    report_url: null,
    created_at: now,
    updated_at: now,
  };
  store.inspections.unshift(record);
  return record;
}

export async function getPublicStats() {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [{ count: approvedCount }, { count: pendingCount }, { count: brokerCount }, { data: clusterRows }] =
      await Promise.all([
        supabase.from("factories").select("*", { count: "exact", head: true }).eq("status", "approved"),
        supabase.from("factories").select("*", { count: "exact", head: true }).eq("status", "pending_audit"),
        supabase.from("factories").select("*", { count: "exact", head: true }).eq("status", "flagged_broker"),
        supabase.from("factories").select("industrial_cluster").eq("status", "approved"),
      ]);
    const clustersCovered = new Set(
      (clusterRows ?? []).map((r) => r.industrial_cluster).filter(Boolean)
    ).size;
    return {
      verifiedFactories: approvedCount ?? 0,
      pendingAudit: pendingCount ?? 0,
      brokersBlocked: brokerCount ?? 0,
      clustersCovered,
    };
  }
  if (!isDemoModeEnabled()) {
    return {
      verifiedFactories: 0,
      pendingAudit: 0,
      brokersBlocked: 0,
      clustersCovered: 0,
    };
  }
  const store = getDemoStore();
  return {
    verifiedFactories: store.factories.filter((f) => f.status === "approved").length,
    pendingAudit: store.factories.filter((f) => f.status === "pending_audit").length,
    brokersBlocked: store.factories.filter((f) => f.status === "flagged_broker").length,
    clustersCovered: new Set(store.factories.map((f) => f.industrial_cluster)).size,
  };
}

// =============================================================================
// ADMIN-GOVERNED TAXONOMIES & AGENT PROPOSALS
// =============================================================================

export async function listTaxonomyOptions(params: {
  category?: TaxonomyCategory;
  viewerRole: Profile["role"] | "public";
  viewerUserId?: string | null;
}): Promise<TaxonomyOption[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    let q = supabase
      .from("taxonomy_options")
      .select("*")
      .order("status", { ascending: false })
      .order("label", { ascending: true });

    if (params.category) q = q.eq("category", params.category);

    if (params.viewerRole === "admin") {
      // Admin sees pending, approved, and rejected
    } else if (params.viewerRole === "agent" && params.viewerUserId) {
      q = q.or(`status.eq.approved,and(proposed_by.eq.${params.viewerUserId},status.eq.pending)`);
    } else {
      q = q.eq("status", "approved");
    }

    const { data, error } = await q;
    if (error || !data) return [];

    const rows = data as Array<Record<string, unknown>>;
    const proposerIds = Array.from(
      new Set(
        rows
          .map((row) => row.proposed_by)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    );

    const proposerMap = new Map<string, { full_name: string; agent_code: string | null }>();
    if (proposerIds.length > 0) {
      const { data: proposers } = await supabase
        .from("profiles")
        .select("id, full_name, agent_code")
        .in("id", proposerIds);
      for (const p of (proposers ?? []) as Array<{
        id: string;
        full_name: string;
        agent_code: string | null;
      }>) {
        proposerMap.set(p.id, { full_name: p.full_name, agent_code: p.agent_code });
      }
    }

    return rows.map((row) => {
      const proposerId = typeof row.proposed_by === "string" ? row.proposed_by : null;
      const p = proposerId ? proposerMap.get(proposerId) ?? null : null;
      return {
        ...(row as unknown as TaxonomyOption),
        proposed_by_name: p?.full_name ?? null,
        proposed_by_code: p?.agent_code ?? null,
      };
    });
  }

  if (!isDemoModeEnabled()) return [];

  const store = getDemoStore();
  let items = store.taxonomyOptions.slice();
  if (params.category) items = items.filter((t) => t.category === params.category);

  if (params.viewerRole === "admin") {
    // all statuses
  } else if (params.viewerRole === "agent" && params.viewerUserId) {
    items = items.filter(
      (t) =>
        t.status === "approved" ||
        (t.status === "pending" && t.proposed_by === params.viewerUserId)
    );
  } else {
    items = items.filter((t) => t.status === "approved");
  }

  return items.sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (b.status === "pending" && a.status !== "pending") return 1;
    return a.label.localeCompare(b.label);
  });
}

export async function getGroupedTaxonomies(viewer: {
  viewerRole: Profile["role"] | "public";
  viewerUserId?: string | null;
}): Promise<GroupedTaxonomies> {
  const all = await listTaxonomyOptions(viewer);
  return {
    entity_classifications: all.filter((t) => t.category === "entity_classification"),
    sectors: all.filter((t) => t.category === "sector"),
    industrial_clusters: all.filter((t) => t.category === "industrial_cluster"),
    certifications: all.filter((t) => t.category === "certification"),
    vendor_needs: all.filter((t) => t.category === "vendor_need"),
  };
}

export async function createTaxonomyOption(params: {
  category: TaxonomyCategory;
  label: string;
  description?: string | null;
  is_broker_risk?: boolean;
  actor: Profile;
}): Promise<
  | { ok: true; option: TaxonomyOption }
  | { ok: false; error: "DUPLICATE" | "NOT_CONFIGURED"; message: string }
> {
  const cleanLabel = params.label.trim();
  const status = params.actor.role === "admin" ? "approved" : "pending";
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("taxonomy_options")
      .select("id, status")
      .eq("category", params.category)
      .ilike("label", cleanLabel)
      .maybeSingle();

    if (existing) {
      return {
        ok: false,
        error: "DUPLICATE",
        message: `"${cleanLabel}" already exists (${existing.status}).`,
      };
    }

    const { data, error } = await supabase
      .from("taxonomy_options")
      .insert({
        category: params.category,
        label: cleanLabel,
        description: params.description?.trim() || null,
        is_broker_risk: Boolean(params.is_broker_risk),
        status,
        proposed_by: params.actor.id,
        reviewed_by: status === "approved" ? params.actor.id : null,
      })
      .select()
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: "DUPLICATE",
        message: error?.message || "Could not create option.",
      };
    }

    return {
      ok: true,
      option: {
        ...(data as TaxonomyOption),
        proposed_by_name: params.actor.full_name,
        proposed_by_code: params.actor.agent_code ?? (params.actor.role === "admin" ? "ADMIN" : null),
      },
    };
  }

  if (!isDemoModeEnabled()) {
    return {
      ok: false,
      error: "NOT_CONFIGURED",
      message: "Supabase database is not configured.",
    };
  }

  const store = getDemoStore();
  const dup = store.taxonomyOptions.find(
    (t) =>
      t.category === params.category &&
      t.label.trim().toLowerCase() === cleanLabel.toLowerCase()
  );
  if (dup) {
    return {
      ok: false,
      error: "DUPLICATE",
      message: `"${cleanLabel}" already exists in this category (${dup.status}).`,
    };
  }

  const option: TaxonomyOption = {
    id: `tax-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: params.category,
    label: cleanLabel,
    description: params.description?.trim() || null,
    is_broker_risk: Boolean(params.is_broker_risk),
    status,
    proposed_by: params.actor.id,
    proposed_by_name: params.actor.full_name,
    proposed_by_code: params.actor.agent_code ?? (params.actor.role === "admin" ? "ADMIN" : null),
    reviewed_by: status === "approved" ? params.actor.id : null,
    review_notes: null,
    created_at: now,
    updated_at: now,
  };
  store.taxonomyOptions.unshift(option);
  return { ok: true, option };
}

export async function reviewTaxonomyOption(params: {
  id: string;
  action: "approve" | "reject" | "update";
  reviewNotes?: string;
  description?: string | null;
  is_broker_risk?: boolean;
  label?: string;
  adminId: string;
}): Promise<TaxonomyOption | null> {
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const patch: Record<string, unknown> = {
      reviewed_by: params.adminId,
      updated_at: now,
    };
    if (params.action === "approve") patch.status = "approved";
    if (params.action === "reject") patch.status = "rejected";
    if (params.reviewNotes !== undefined) patch.review_notes = params.reviewNotes?.trim() || null;
    if (params.description !== undefined) patch.description = params.description?.trim() || null;
    if (typeof params.is_broker_risk === "boolean") patch.is_broker_risk = params.is_broker_risk;
    if (params.label?.trim()) patch.label = params.label.trim();

    const { data } = await supabase
      .from("taxonomy_options")
      .update(patch)
      .eq("id", params.id)
      .select()
      .single();
    return (data as TaxonomyOption) ?? null;
  }

  if (!isDemoModeEnabled()) return null;

  const store = getDemoStore();
  const item = store.taxonomyOptions.find((t) => t.id === params.id);
  if (!item) return null;
  if (params.action === "approve") item.status = "approved";
  if (params.action === "reject") item.status = "rejected";
  item.reviewed_by = params.adminId;
  if (params.reviewNotes !== undefined) item.review_notes = params.reviewNotes?.trim() || null;
  if (params.description !== undefined) item.description = params.description?.trim() || null;
  if (typeof params.is_broker_risk === "boolean") item.is_broker_risk = params.is_broker_risk;
  if (params.label?.trim()) item.label = params.label.trim();
  item.updated_at = now;
  return item;
}

export async function deleteTaxonomyOption(id: string): Promise<boolean> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.from("taxonomy_options").delete().eq("id", id);
    return !error;
  }
  if (!isDemoModeEnabled()) return false;
  const store = getDemoStore();
  const idx = store.taxonomyOptions.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  store.taxonomyOptions.splice(idx, 1);
  return true;
}

// =============================================================================
// SUPER ADMIN: AUDIT LOGS, EXECUTIVE OVERVIEW & DISCORD-STYLE RBAC
// =============================================================================

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export interface RecordAuditLogInput {
  actorId: string | null;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  targetLabel?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAdminAuditLog(entry: RecordAuditLogInput): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseAdminConfigured()) {
    try {
      const supabase = createSupabaseAdminClient();
      await supabase.from("admin_audit_logs").insert({
        actor_id: entry.actorId,
        actor_name: entry.actorName,
        action: entry.action,
        target_type: entry.targetType,
        target_id: entry.targetId ?? null,
        target_label: entry.targetLabel ?? null,
        metadata: entry.metadata ?? {},
      });
    } catch {
      // Non-fatal if migration 0006 is not applied yet
    }
    return;
  }
  if (!isDemoModeEnabled()) return;
  const store = getDemoStore();
  store.adminAuditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actor_id: entry.actorId,
    actor_name: entry.actorName,
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId ?? null,
    target_label: entry.targetLabel ?? null,
    metadata: entry.metadata ?? {},
    created_at: now,
  });
  if (store.adminAuditLogs.length > 250) {
    store.adminAuditLogs.length = 250;
  }
}

export interface AuditLogFilterOptions {
  limit?: number;
  action?: string;
  targetType?: string;
  q?: string;
}

export async function listAdminAuditLogs(
  options: number | AuditLogFilterOptions = 30
): Promise<AdminAuditLog[]> {
  const opts: AuditLogFilterOptions = typeof options === "number" ? { limit: options } : options;
  const limit = Math.max(1, Math.min(250, opts.limit ?? 30));
  const action = opts.action?.trim();
  const targetType = opts.targetType?.trim();
  const q = opts.q?.trim().toLowerCase();

  let rows: AdminAuditLog[] = [];

  if (isSupabaseAdminConfigured()) {
    try {
      const supabase = createSupabaseAdminClient();
      let query = supabase
        .from("admin_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (action && action !== "all") query = query.eq("action", action);
      if (targetType && targetType !== "all") query = query.eq("target_type", targetType);

      const { data, error } = await query;
      if (error) {
        if (isMissingTableError(error)) return [];
        return [];
      }
      rows = (data ?? []) as AdminAuditLog[];
    } catch {
      return [];
    }
  } else if (isDemoModeEnabled()) {
    rows = getDemoStore().adminAuditLogs.slice();
    if (action && action !== "all") rows = rows.filter((r) => r.action === action);
    if (targetType && targetType !== "all") rows = rows.filter((r) => r.target_type === targetType);
  } else {
    return [];
  }

  if (q) {
    rows = rows.filter((r) =>
      [r.actor_name, r.action, r.target_type, r.target_label ?? "", r.target_id ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  return rows.slice(0, limit);
}

export function getIntegrationReadiness() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseConfigured = Boolean(
    supabaseUrl &&
      supabaseAnon &&
      supabaseUrl.startsWith("https://") &&
      !supabaseUrl.includes("xxxx.supabase.co") &&
      supabaseAnon.length > 20
  );
  const supabaseAdminConfigured =
    supabaseConfigured &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.length > 20);

  return {
    supabase: supabaseConfigured,
    supabaseAdmin: supabaseAdminConfigured,
    gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 8),
    whatsapp: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN &&
        process.env.WHATSAPP_PHONE_NUMBER_ID &&
        process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
    ),
    sslcommerz: Boolean(
      process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWORD
    ),
    paddle: Boolean(process.env.PADDLE_API_KEY && process.env.PADDLE_WEBHOOK_SECRET),
    cronSecret: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length > 4),
    demoMode: !supabaseConfigured && process.env.ENABLE_DEMO_MODE === "true",
  };
}

function topCounts(values: string[], limit = 6): Array<{ label: string; count: number }> {
  const map = new Map<string, number>();
  for (const v of values) {
    const key = v.trim();
    if (!key) continue;
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export async function getAdminNavCounts(): Promise<AdminNavCounts> {
  const nowIso = new Date().toISOString();
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [
      { count: pendingAudits },
      { count: pendingTaxonomies },
      { count: pendingPhoneCalls },
      { count: openInspections },
      { count: overdueRefreshes },
    ] = await Promise.all([
      supabase.from("factories").select("*", { count: "exact", head: true }).eq("status", "pending_audit"),
      supabase.from("taxonomy_options").select("*", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("agent_payouts").select("*", { count: "exact", head: true }).eq("phone_audit_status", "pending"),
      supabase
        .from("inspection_requests")
        .select("*", { count: "exact", head: true })
        .in("status", ["requested", "assigned", "in_progress"]),
      supabase
        .from("factories")
        .select("*", { count: "exact", head: true })
        .eq("status", "approved")
        .eq("whatsapp_opt_in", "Yes")
        .lte("next_refresh_due_at", nowIso),
    ]);
    return {
      pendingAudits: pendingAudits ?? 0,
      pendingTaxonomies: pendingTaxonomies ?? 0,
      pendingPhoneCalls: pendingPhoneCalls ?? 0,
      openInspections: openInspections ?? 0,
      overdueRefreshes: overdueRefreshes ?? 0,
    };
  }
  if (!isDemoModeEnabled()) {
    return {
      pendingAudits: 0,
      pendingTaxonomies: 0,
      pendingPhoneCalls: 0,
      openInspections: 0,
      overdueRefreshes: 0,
    };
  }
  const store = getDemoStore();
  return {
    pendingAudits: store.factories.filter((f) => f.status === "pending_audit").length,
    pendingTaxonomies: store.taxonomyOptions.filter((t) => t.status === "pending").length,
    pendingPhoneCalls: store.payouts.filter((p) => p.phone_audit_status === "pending").length,
    openInspections: store.inspections.filter((i) =>
      ["requested", "assigned", "in_progress"].includes(i.status)
    ).length,
    overdueRefreshes: store.factories.filter(
      (f) =>
        f.status === "approved" &&
        f.whatsapp_opt_in === "Yes" &&
        new Date(f.next_refresh_due_at).getTime() <= Date.now()
    ).length,
  };
}

export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const readiness = getIntegrationReadiness();
  const nowMs = Date.now();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [
      { data: facRows },
      { data: profRows },
      { data: payoutRows },
      { data: txRows },
      { data: inspRows },
      { data: contactRows },
      { count: pendingTaxCount },
      recentAuditLogs,
    ] = await Promise.all([
      supabase
        .from("factories")
        .select("status, primary_sector, industrial_cluster, whatsapp_opt_in, next_refresh_due_at"),
      supabase.from("profiles").select("role, is_active"),
      supabase.from("agent_payouts").select("amount_bdt, status, phone_audit_status"),
      supabase.from("credit_transactions").select("currency, amount, credits_delta, gateway"),
      supabase.from("inspection_requests").select("status, amount_usd"),
      supabase
        .from("factory_contacts")
        .select("purpose, unlock_count_30d")
        .eq("purpose", "procurement_vendor")
        .gte("unlock_count_30d", VENDOR_SPAM_CAP_30D),
      supabase.from("taxonomy_options").select("*", { count: "exact", head: true }).eq("status", "pending"),
      listAdminAuditLogs(12),
    ]);

    const factories = facRows ?? [];
    const approved = factories.filter((f) => f.status === "approved").length;
    const pending_audit = factories.filter((f) => f.status === "pending_audit").length;
    const flagged_broker = factories.filter((f) => f.status === "flagged_broker").length;
    const rejected = factories.filter((f) => f.status === "rejected").length;
    const needs_refresh = factories.filter((f) => f.status === "needs_refresh").length;
    const reviewedDenom = approved + flagged_broker + rejected;
    const overdueRefreshes = factories.filter(
      (f) =>
        f.status === "approved" &&
        f.whatsapp_opt_in === "Yes" &&
        f.next_refresh_due_at &&
        new Date(f.next_refresh_due_at).getTime() <= nowMs
    ).length;

    const profiles = profRows ?? [];
    const payouts = payoutRows ?? [];
    const txs = txRows ?? [];
    const insps = inspRows ?? [];

    const revenueBdt = txs
      .filter((t) => t.currency === "BDT")
      .reduce((sum, t) => sum + Number(t.amount ?? 0), 0);
    const revenueUsd = txs
      .filter((t) => t.currency === "USD")
      .reduce((sum, t) => sum + Number(t.amount ?? 0), 0);
    const creditsIssued = txs
      .filter((t) => Number(t.credits_delta ?? 0) > 0)
      .reduce((sum, t) => sum + Number(t.credits_delta ?? 0), 0);
    const creditsConsumed = txs
      .filter((t) => Number(t.credits_delta ?? 0) < 0)
      .reduce((sum, t) => sum + Math.abs(Number(t.credits_delta ?? 0)), 0);

    const pendingPayoutRows = payouts.filter((p) => p.status === "pending" || p.status === "batched");
    const openInspectionsCount = insps.filter((i) =>
      ["requested", "assigned", "in_progress"].includes(i.status)
    ).length;
    const inspectionsRevenueUsd = insps
      .filter((i) => i.status !== "cancelled")
      .reduce((sum, i) => sum + Number(i.amount_usd ?? 0), 0);
    const pendingPhoneCalls = payouts.filter((p) => p.phone_audit_status === "pending").length;

    return {
      factories: {
        total: factories.length,
        approved,
        pending_audit,
        flagged_broker,
        rejected,
        needs_refresh,
        brokerBlockRatePct: reviewedDenom > 0 ? Math.round((flagged_broker / reviewedDenom) * 100) : 0,
      },
      users: {
        total: profiles.length,
        active: profiles.filter((p) => p.is_active !== false).length,
        suspended: profiles.filter((p) => p.is_active === false).length,
        admins: profiles.filter((p) => p.role === "admin").length,
        agents: profiles.filter((p) => p.role === "agent").length,
        vendors: profiles.filter((p) => p.role === "vendor").length,
        buyers: profiles.filter((p) => p.role === "buyer").length,
      },
      finance: {
        revenueBdt,
        revenueUsd: revenueUsd + inspectionsRevenueUsd,
        creditsIssued,
        creditsConsumed,
        pendingPayoutsBdt: pendingPayoutRows.reduce((s, p) => s + Number(p.amount_bdt ?? 0), 0),
        pendingPayoutsCount: pendingPayoutRows.length,
        heldPayoutsBdt: payouts
          .filter((p) => p.status === "held")
          .reduce((s, p) => s + Number(p.amount_bdt ?? 0), 0),
        paidPayoutsBdt: payouts
          .filter((p) => p.status === "paid")
          .reduce((s, p) => s + Number(p.amount_bdt ?? 0), 0),
        openInspectionsCount,
        inspectionsRevenueUsd,
      },
      queues: {
        pendingAudits: pending_audit,
        pendingTaxonomies: pendingTaxCount ?? 0,
        pendingPhoneCalls,
        openInspections: openInspectionsCount,
        overdueRefreshes,
        cooldownContacts: (contactRows ?? []).length,
      },
      bySector: topCounts(factories.map((f) => String(f.primary_sector ?? "")), 6),
      byCluster: topCounts(factories.map((f) => String(f.industrial_cluster ?? "")), 6),
      readiness,
      recentAuditLogs,
    };
  }

  if (!isDemoModeEnabled()) {
    return {
      factories: {
        total: 0,
        approved: 0,
        pending_audit: 0,
        flagged_broker: 0,
        rejected: 0,
        needs_refresh: 0,
        brokerBlockRatePct: 0,
      },
      users: { total: 0, active: 0, suspended: 0, admins: 0, agents: 0, vendors: 0, buyers: 0 },
      finance: {
        revenueBdt: 0,
        revenueUsd: 0,
        creditsIssued: 0,
        creditsConsumed: 0,
        pendingPayoutsBdt: 0,
        pendingPayoutsCount: 0,
        heldPayoutsBdt: 0,
        paidPayoutsBdt: 0,
        openInspectionsCount: 0,
        inspectionsRevenueUsd: 0,
      },
      queues: {
        pendingAudits: 0,
        pendingTaxonomies: 0,
        pendingPhoneCalls: 0,
        openInspections: 0,
        overdueRefreshes: 0,
        cooldownContacts: 0,
      },
      bySector: [],
      byCluster: [],
      readiness,
      recentAuditLogs: [],
    };
  }

  const store = getDemoStore();
  const approved = store.factories.filter((f) => f.status === "approved").length;
  const pending_audit = store.factories.filter((f) => f.status === "pending_audit").length;
  const flagged_broker = store.factories.filter((f) => f.status === "flagged_broker").length;
  const rejected = store.factories.filter((f) => f.status === "rejected").length;
  const needs_refresh = store.factories.filter((f) => f.status === "needs_refresh").length;
  const reviewedDenom = approved + flagged_broker + rejected;

  const overdueRefreshes = store.factories.filter(
    (f) =>
      f.status === "approved" &&
      f.whatsapp_opt_in === "Yes" &&
      new Date(f.next_refresh_due_at).getTime() <= nowMs
  ).length;
  const cooldownContacts = store.contacts.filter(
    (c) => c.purpose === "procurement_vendor" && c.unlock_count_30d >= VENDOR_SPAM_CAP_30D
  ).length;
  const pendingTaxonomies = store.taxonomyOptions.filter((t) => t.status === "pending").length;
  const pendingPhoneCalls = store.payouts.filter((p) => p.phone_audit_status === "pending").length;
  const openInspectionsCount = store.inspections.filter((i) =>
    ["requested", "assigned", "in_progress"].includes(i.status)
  ).length;
  const inspectionsRevenueUsd = store.inspections
    .filter((i) => i.status !== "cancelled")
    .reduce((s, i) => s + i.amount_usd, 0);

  const revenueBdt = store.transactions
    .filter((t) => t.currency === "BDT")
    .reduce((s, t) => s + t.amount, 0);
  const revenueUsd = store.transactions
    .filter((t) => t.currency === "USD")
    .reduce((s, t) => s + t.amount, 0);
  const creditsIssued = store.transactions
    .filter((t) => t.credits_delta > 0)
    .reduce((s, t) => s + t.credits_delta, 0);
  const creditsConsumed = store.transactions
    .filter((t) => t.credits_delta < 0)
    .reduce((s, t) => s + Math.abs(t.credits_delta), 0);

  const pendingPayoutRows = store.payouts.filter((p) => p.status === "pending" || p.status === "batched");

  return {
    factories: {
      total: store.factories.length,
      approved,
      pending_audit,
      flagged_broker,
      rejected,
      needs_refresh,
      brokerBlockRatePct: reviewedDenom > 0 ? Math.round((flagged_broker / reviewedDenom) * 100) : 0,
    },
    users: {
      total: store.profiles.length,
      active: store.profiles.filter((p) => p.is_active !== false).length,
      suspended: store.profiles.filter((p) => p.is_active === false).length,
      admins: store.profiles.filter((p) => p.role === "admin").length,
      agents: store.profiles.filter((p) => p.role === "agent").length,
      vendors: store.profiles.filter((p) => p.role === "vendor").length,
      buyers: store.profiles.filter((p) => p.role === "buyer").length,
    },
    finance: {
      revenueBdt,
      revenueUsd: revenueUsd + inspectionsRevenueUsd,
      creditsIssued,
      creditsConsumed,
      pendingPayoutsBdt: pendingPayoutRows.reduce((s, p) => s + p.amount_bdt, 0),
      pendingPayoutsCount: pendingPayoutRows.length,
      heldPayoutsBdt: store.payouts
        .filter((p) => p.status === "held")
        .reduce((s, p) => s + p.amount_bdt, 0),
      paidPayoutsBdt: store.payouts
        .filter((p) => p.status === "paid")
        .reduce((s, p) => s + p.amount_bdt, 0),
      openInspectionsCount,
      inspectionsRevenueUsd,
    },
    queues: {
      pendingAudits: pending_audit,
      pendingTaxonomies,
      pendingPhoneCalls,
      openInspections: openInspectionsCount,
      overdueRefreshes,
      cooldownContacts,
    },
    bySector: topCounts(store.factories.map((f) => f.primary_sector), 6),
    byCluster: topCounts(store.factories.map((f) => f.industrial_cluster), 6),
    readiness,
    recentAuditLogs: store.adminAuditLogs.slice(0, 12),
  };
}

export interface RbacDirectoryUser {
  id: string;
  full_name: string;
  email?: string;
  role: UserRole;
  company_name?: string | null;
  agent_code?: string | null;
  is_active: boolean;
  role_ids: string[];
  highest_role_position: number;
}

export async function listRbacRolesWithMembers(): Promise<{
  roles: RbacRoleWithMembers[];
  users: RbacDirectoryUser[];
  migrationPending?: boolean;
}> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [{ data: roleRows, error: roleErr }, { data: assignRows }, { data: profRows }] =
      await Promise.all([
        supabase.from("rbac_roles").select("*").order("position", { ascending: false }),
        supabase.from("user_rbac_roles").select("*"),
        supabase.from("profiles").select("id, full_name, role, company_name, agent_code, is_active").order("created_at", { ascending: true }),
      ]);

    if (roleErr && isMissingTableError(roleErr)) {
      const now = new Date().toISOString();
      const seedRoles: RbacRoleWithMembers[] = DEFAULT_SEED_ROLES.map((r) => ({
        ...r,
        created_at: now,
        updated_at: now,
        member_count: 0,
        members: [],
      }));
      const users: RbacDirectoryUser[] = (profRows ?? []).map((p) => ({
        ...(p as RbacDirectoryUser),
        role_ids: p.role === "admin" ? [DEFAULT_SEED_ROLES[0].id] : [],
        highest_role_position: p.role === "admin" ? 1000 : 0,
      }));
      return { roles: seedRoles, users, migrationPending: true };
    }

    const roles = ((roleRows ?? []) as RbacRole[]).sort((a, b) => b.position - a.position);
    const assignments = (assignRows ?? []) as Array<{ user_id: string; role_id: string }>;
    const rolePosMap = new Map(roles.map((r) => [r.id, r.position]));

    const userRoleMap = new Map<string, string[]>();
    for (const a of assignments) {
      const list = userRoleMap.get(a.user_id) ?? [];
      list.push(a.role_id);
      userRoleMap.set(a.user_id, list);
    }

    const users: RbacDirectoryUser[] = (profRows ?? []).map((p) => {
      const roleIds = userRoleMap.get(p.id) ?? [];
      const highest = roleIds.reduce((max, rid) => Math.max(max, rolePosMap.get(rid) ?? 0), 0);
      return {
        id: p.id,
        full_name: p.full_name,
        role: p.role as UserRole,
        company_name: p.company_name,
        agent_code: p.agent_code,
        is_active: p.is_active !== false,
        role_ids: roleIds,
        highest_role_position: highest,
      };
    });

    const userById = new Map(users.map((u) => [u.id, u]));
    const rolesWithMembers: RbacRoleWithMembers[] = roles.map((r) => {
      const memberIds = assignments.filter((a) => a.role_id === r.id).map((a) => a.user_id);
      const members = memberIds
        .map((id) => userById.get(id))
        .filter((u): u is RbacDirectoryUser => Boolean(u))
        .map((u) => ({
          id: u.id,
          full_name: u.full_name,
          email: u.email,
          role: u.role,
          agent_code: u.agent_code,
          is_active: u.is_active,
          highest_role_position: u.highest_role_position,
        }));
      return {
        ...r,
        member_count: members.length,
        members,
      };
    });

    return { roles: rolesWithMembers, users };
  }

  if (!isDemoModeEnabled()) {
    return { roles: [], users: [] };
  }

  const store = getDemoStore();
  const roles = store.rbacRoles.slice().sort((a, b) => b.position - a.position);
  const rolePosMap = new Map(roles.map((r) => [r.id, r.position]));

  const users: RbacDirectoryUser[] = store.profiles.map((p) => {
    const roleIds = store.userRoleAssignments
      .filter((a) => a.user_id === p.id)
      .map((a) => a.role_id);
    const highest = roleIds.reduce((max, rid) => Math.max(max, rolePosMap.get(rid) ?? 0), 0);
    return {
      id: p.id,
      full_name: p.full_name,
      email: p.email,
      role: p.role,
      company_name: p.company_name,
      agent_code: p.agent_code,
      is_active: p.is_active !== false,
      role_ids: roleIds,
      highest_role_position: highest,
    };
  });

  const userById = new Map(users.map((u) => [u.id, u]));
  const rolesWithMembers: RbacRoleWithMembers[] = roles.map((r) => {
    const memberIds = store.userRoleAssignments
      .filter((a) => a.role_id === r.id)
      .map((a) => a.user_id);
    const members = memberIds
      .map((id) => userById.get(id))
      .filter((u): u is RbacDirectoryUser => Boolean(u))
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        role: u.role,
        agent_code: u.agent_code,
        is_active: u.is_active,
        highest_role_position: u.highest_role_position,
      }));
    return {
      ...r,
      permissions: [...r.permissions],
      member_count: members.length,
      members,
    };
  });

  return { roles: rolesWithMembers, users };
}

export async function getRbacRoleById(roleId: string): Promise<RbacRole | null> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("rbac_roles").select("*").eq("id", roleId).maybeSingle();
    if (error || !data) return null;
    return data as RbacRole;
  }
  if (!isDemoModeEnabled()) return null;
  const found = getDemoStore().rbacRoles.find((r) => r.id === roleId);
  return found ? { ...found, permissions: [...found.permissions] } : null;
}

export async function createRbacRole(params: {
  name: string;
  description?: string | null;
  color: string;
  position: number;
  permissions: PermissionKey[];
}): Promise<{ ok: true; role: RbacRole } | { ok: false; status: number; message: string }> {
  const cleanName = params.name.trim();
  const slugBase = slugifyRoleName(cleanName);
  const safeColor = isHexColor(params.color) ? params.color : "#475569";
  const safePerms = Array.from(new Set(params.permissions.filter((p) => PERMISSION_SET.has(p))));
  const safePosition = Math.max(10, Math.min(999, Math.round(params.position)));
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("rbac_roles")
      .select("id")
      .eq("slug", slugBase)
      .maybeSingle();
    const slug = existing ? `${slugBase}_${String(Date.now()).slice(-4)}` : slugBase;

    const { data, error } = await supabase
      .from("rbac_roles")
      .insert({
        slug,
        name: cleanName,
        description: params.description?.trim() || null,
        color: safeColor,
        position: safePosition,
        permissions: safePerms,
        is_system: false,
      })
      .select()
      .single();

    if (error || !data) {
      return {
        ok: false,
        status: isMissingTableError(error) ? 503 : 400,
        message: isMissingTableError(error)
          ? "RBAC tables missing. Apply supabase/migrations/0006_super_admin_features.sql first."
          : error?.message || "Could not create role.",
      };
    }
    return { ok: true, role: data as RbacRole };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const dup = store.rbacRoles.some((r) => r.slug === slugBase);
  const role: RbacRole = {
    id: `role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slug: dup ? `${slugBase}_${String(Date.now()).slice(-4)}` : slugBase,
    name: cleanName,
    description: params.description?.trim() || null,
    color: safeColor,
    position: safePosition,
    permissions: safePerms,
    is_system: false,
    member_count: 0,
    created_at: now,
    updated_at: now,
  };
  store.rbacRoles.push(role);
  return { ok: true, role: { ...role, permissions: [...role.permissions] } };
}

export async function updateRbacRole(params: {
  id: string;
  name?: string;
  description?: string | null;
  color?: string;
  position?: number;
  permissions?: PermissionKey[];
}): Promise<{ ok: true; role: RbacRole } | { ok: false; status: number; message: string }> {
  const existing = await getRbacRoleById(params.id);
  if (!existing) return { ok: false, status: 404, message: "Role not found." };

  const isSuper = existing.slug === SUPER_ADMIN_SLUG;
  const nextName = params.name?.trim() || existing.name;
  const nextDesc =
    params.description !== undefined ? params.description?.trim() || null : existing.description;
  const nextColor = params.color && isHexColor(params.color) ? params.color : existing.color;
  const nextPosition = isSuper
    ? 1000
    : params.position !== undefined
    ? Math.max(10, Math.min(999, Math.round(params.position)))
    : existing.position;
  const nextPerms = isSuper
    ? (["administrator"] as PermissionKey[])
    : params.permissions !== undefined
    ? Array.from(new Set(params.permissions.filter((p) => PERMISSION_SET.has(p))))
    : existing.permissions;
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("rbac_roles")
      .update({
        name: nextName,
        description: nextDesc,
        color: nextColor,
        position: nextPosition,
        permissions: nextPerms,
        updated_at: now,
      })
      .eq("id", params.id)
      .select()
      .single();
    if (error || !data) {
      return { ok: false, status: 500, message: error?.message || "Could not update role." };
    }
    return { ok: true, role: data as RbacRole };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const role = getDemoStore().rbacRoles.find((r) => r.id === params.id);
  if (!role) return { ok: false, status: 404, message: "Role not found." };
  role.name = nextName;
  role.description = nextDesc;
  role.color = nextColor;
  role.position = nextPosition;
  role.permissions = nextPerms;
  role.updated_at = now;
  return { ok: true, role: { ...role, permissions: [...role.permissions] } };
}

export async function deleteRbacRole(
  roleId: string
): Promise<{ ok: true; deletedName: string } | { ok: false; status: number; message: string }> {
  const existing = await getRbacRoleById(roleId);
  if (!existing) return { ok: false, status: 404, message: "Role not found." };
  if (existing.is_system || existing.slug === SUPER_ADMIN_SLUG) {
    return { ok: false, status: 400, message: "System roles cannot be deleted." };
  }

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.from("rbac_roles").delete().eq("id", roleId);
    if (error) return { ok: false, status: 500, message: error.message };
    return { ok: true, deletedName: existing.name };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  store.rbacRoles = store.rbacRoles.filter((r) => r.id !== roleId);
  store.userRoleAssignments = store.userRoleAssignments.filter((a) => a.role_id !== roleId);
  return { ok: true, deletedName: existing.name };
}

export async function reorderRbacRoles(
  orderedRoleIds: string[]
): Promise<{ ok: true; roles: RbacRole[] } | { ok: false; status: number; message: string }> {
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: currentRows, error } = await supabase.from("rbac_roles").select("*");
    if (error || !currentRows) {
      return { ok: false, status: 500, message: error?.message || "Failed to load roles." };
    }
    const allRoles = currentRows as RbacRole[];
    const superRole = allRoles.find((r) => r.slug === SUPER_ADMIN_SLUG);
    const nonSuperOrdered = orderedRoleIds.filter((id) => id !== superRole?.id);
    const missingNonSuper = allRoles
      .filter((r) => r.slug !== SUPER_ADMIN_SLUG && !nonSuperOrdered.includes(r.id))
      .sort((a, b) => b.position - a.position)
      .map((r) => r.id);
    const finalNonSuper = [...nonSuperOrdered, ...missingNonSuper];

    const total = finalNonSuper.length;
    for (let i = 0; i < total; i++) {
      const pos = Math.max(10, Math.min(990, Math.round(((total - i) / (total + 1)) * 900)));
      await supabase
        .from("rbac_roles")
        .update({ position: pos, updated_at: now })
        .eq("id", finalNonSuper[i]);
    }
    if (superRole) {
      await supabase.from("rbac_roles").update({ position: 1000, updated_at: now }).eq("id", superRole.id);
    }

    const { data: updated } = await supabase
      .from("rbac_roles")
      .select("*")
      .order("position", { ascending: false });
    return { ok: true, roles: (updated ?? []) as RbacRole[] };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const superRole = store.rbacRoles.find((r) => r.slug === SUPER_ADMIN_SLUG);
  const nonSuperOrdered = orderedRoleIds.filter((id) => id !== superRole?.id);
  const missingNonSuper = store.rbacRoles
    .filter((r) => r.slug !== SUPER_ADMIN_SLUG && !nonSuperOrdered.includes(r.id))
    .sort((a, b) => b.position - a.position)
    .map((r) => r.id);
  const finalNonSuper = [...nonSuperOrdered, ...missingNonSuper];

  const total = finalNonSuper.length;
  for (let i = 0; i < total; i++) {
    const pos = Math.max(10, Math.min(990, Math.round(((total - i) / (total + 1)) * 900)));
    const target = store.rbacRoles.find((r) => r.id === finalNonSuper[i]);
    if (target) {
      target.position = pos;
      target.updated_at = now;
    }
  }
  if (superRole) {
    superRole.position = 1000;
    superRole.updated_at = now;
  }

  return {
    ok: true,
    roles: store.rbacRoles
      .slice()
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ ...r, permissions: [...r.permissions] })),
  };
}

export async function assignUserRbacRole(params: {
  userId: string;
  roleId: string;
  assignedBy: string;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const now = new Date().toISOString();
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase.from("user_rbac_roles").upsert(
      {
        user_id: params.userId,
        role_id: params.roleId,
        assigned_by: params.assignedBy,
        assigned_at: now,
      },
      { onConflict: "user_id,role_id", ignoreDuplicates: true }
    );
    if (error) return { ok: false, status: 500, message: error.message };
    return { ok: true };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const exists = store.userRoleAssignments.some(
    (a) => a.user_id === params.userId && a.role_id === params.roleId
  );
  if (!exists) {
    store.userRoleAssignments.push({
      user_id: params.userId,
      role_id: params.roleId,
      assigned_by: params.assignedBy,
      assigned_at: now,
    });
  }
  return { ok: true };
}

export async function removeUserRbacRole(params: {
  userId: string;
  roleId: string;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const { roles, users } = await listRbacRolesWithMembers();
  const targetRole = roles.find((r) => r.id === params.roleId);
  if (!targetRole) return { ok: false, status: 404, message: "Role not found." };

  // Last-active-Super-Admin protection
  if (targetRole.permissions.includes("administrator")) {
    const adminRoleIds = new Set(
      roles.filter((r) => r.permissions.includes("administrator")).map((r) => r.id)
    );
    const remainingActiveSuperAdmins = users.filter((u) => {
      if (!u.is_active) return false;
      const effectiveRoleIds =
        u.id === params.userId ? u.role_ids.filter((id) => id !== params.roleId) : u.role_ids;
      return effectiveRoleIds.some((id) => adminRoleIds.has(id));
    });
    if (remainingActiveSuperAdmins.length === 0) {
      return {
        ok: false,
        status: 409,
        message: "Cannot remove the last active Super Admin. Assign another active member first.",
      };
    }
  }

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { error } = await supabase
      .from("user_rbac_roles")
      .delete()
      .eq("user_id", params.userId)
      .eq("role_id", params.roleId);
    if (error) return { ok: false, status: 500, message: error.message };
    return { ok: true };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  store.userRoleAssignments = store.userRoleAssignments.filter(
    (a) => !(a.user_id === params.userId && a.role_id === params.roleId)
  );
  return { ok: true };
}

// =============================================================================
// PHASE 2: USERS & AGENTS GOVERNANCE + LIVE INSPECTION DISPATCH
// =============================================================================

function computeAgentStatsForUser(
  userId: string,
  factories: Array<{ submitted_by: string | null; status: string }>,
  payouts: Array<{ agent_id: string; amount_bdt: number; status: string }>,
  inspections: Array<{ assigned_agent_id: string | null; status: string }>
): AdminAgentStats {
  const userFacs = factories.filter((f) => f.submitted_by === userId);
  const submitted = userFacs.length;
  const approved = userFacs.filter((f) => f.status === "approved").length;
  const flagged_broker = userFacs.filter((f) => f.status === "flagged_broker").length;
  const rejected = userFacs.filter((f) => f.status === "rejected").length;
  const reviewed = approved + flagged_broker + rejected;
  const approval_rate_pct = reviewed > 0 ? Math.round((approved / reviewed) * 100) : 0;

  const userPayouts = payouts.filter((p) => p.agent_id === userId);
  const paid_bdt = userPayouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + Number(p.amount_bdt ?? 0), 0);
  const pending_bdt = userPayouts
    .filter((p) => p.status === "pending" || p.status === "batched")
    .reduce((sum, p) => sum + Number(p.amount_bdt ?? 0), 0);

  const userInsps = inspections.filter((i) => i.assigned_agent_id === userId);
  const inspections_assigned = userInsps.length;
  const inspections_completed = userInsps.filter((i) => i.status === "completed").length;

  return {
    submitted,
    approved,
    flagged_broker,
    rejected,
    approval_rate_pct,
    paid_bdt,
    pending_bdt,
    inspections_assigned,
    inspections_completed,
  };
}

export async function listAdminUsers(filters?: {
  q?: string;
  role?: UserRole | "all";
  status?: "all" | "active" | "suspended";
}): Promise<AdminUserRecord[]> {
  let records: AdminUserRecord[] = [];

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [
      { data: profRows },
      { data: walletRows },
      { data: roleRows, error: roleErr },
      { data: assignRows, error: assignErr },
      { data: facRows },
      { data: payoutRows },
      { data: inspRows },
    ] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase.from("credit_wallets").select("user_id, balance, subscription_tier"),
      supabase.from("rbac_roles").select("id, slug, name, color, position").order("position", { ascending: false }),
      supabase.from("user_rbac_roles").select("user_id, role_id"),
      supabase.from("factories").select("submitted_by, status"),
      supabase.from("agent_payouts").select("agent_id, amount_bdt, status"),
      supabase.from("inspection_requests").select("assigned_agent_id, status"),
    ]);

    const emailMap = new Map<string, string>();
    try {
      const { data: authUsersData } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      for (const u of authUsersData?.users ?? []) {
        if (u.email) emailMap.set(u.id, u.email);
      }
    } catch {
      // Non-fatal if auth.admin.listUsers fails
    }

    const walletMap = new Map(
      (walletRows ?? []).map((w) => [
        String(w.user_id),
        { balance: Number(w.balance ?? 0), tier: String(w.subscription_tier ?? "free") },
      ])
    );

    const hasRbacTables = !(roleErr && isMissingTableError(roleErr)) && !(assignErr && isMissingTableError(assignErr));
    const roleById = new Map(
      (hasRbacTables ? roleRows ?? [] : []).map((r) => [
        String(r.id),
        {
          id: String(r.id),
          slug: String(r.slug),
          name: String(r.name),
          color: String(r.color),
          position: Number(r.position ?? 0),
        },
      ])
    );
    const assignsByUser = new Map<string, string[]>();
    if (hasRbacTables) {
      for (const a of assignRows ?? []) {
        const uid = String(a.user_id);
        const list = assignsByUser.get(uid) ?? [];
        list.push(String(a.role_id));
        assignsByUser.set(uid, list);
      }
    }

    const factories = (facRows ?? []) as Array<{ submitted_by: string | null; status: string }>;
    const payouts = (payoutRows ?? []) as Array<{ agent_id: string; amount_bdt: number; status: string }>;
    const inspections = (inspRows ?? []) as Array<{ assigned_agent_id: string | null; status: string }>;

    records = (profRows ?? []).map((p) => {
      const id = String(p.id);
      const role = p.role as UserRole;
      const wallet = walletMap.get(id) ?? { balance: 0, tier: "free" };
      const assignedIds = assignsByUser.get(id) ?? [];
      const userRoles = assignedIds
        .map((rid) => roleById.get(rid))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .sort((a, b) => b.position - a.position);

      const highest =
        userRoles.length > 0
          ? userRoles[0].position
          : !hasRbacTables && role === "admin"
          ? 1000
          : 0;

      const stats = computeAgentStatsForUser(id, factories, payouts, inspections);
      const includeStats = role === "agent" || stats.submitted > 0 || stats.inspections_assigned > 0;

      return {
        id,
        full_name: String(p.full_name),
        email: emailMap.get(id),
        role,
        company_name: (p.company_name as string | null) ?? null,
        phone: (p.phone as string | null) ?? null,
        agent_code: (p.agent_code as string | null) ?? null,
        is_active: p.is_active !== false,
        created_at: String(p.created_at),
        wallet_balance: wallet.balance,
        subscription_tier: wallet.tier,
        rbac_roles: userRoles,
        highest_role_position: highest,
        agent_stats: includeStats ? stats : undefined,
      };
    });
  } else if (isDemoModeEnabled()) {
    const store = getDemoStore();
    const roleById = new Map(
      store.rbacRoles.map((r) => [
        r.id,
        { id: r.id, slug: r.slug, name: r.name, color: r.color, position: r.position },
      ])
    );
    records = store.profiles.map((p) => {
      const wallet = store.wallets.find((w) => w.user_id === p.id);
      const userRoles = store.userRoleAssignments
        .filter((a) => a.user_id === p.id)
        .map((a) => roleById.get(a.role_id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .sort((a, b) => b.position - a.position);

      const stats = computeAgentStatsForUser(p.id, store.factories, store.payouts, store.inspections);
      const includeStats = p.role === "agent" || stats.submitted > 0 || stats.inspections_assigned > 0;

      return {
        id: p.id,
        full_name: p.full_name,
        email: p.email,
        role: p.role,
        company_name: p.company_name ?? null,
        phone: p.phone ?? null,
        agent_code: p.agent_code ?? null,
        is_active: p.is_active !== false,
        created_at: p.created_at,
        wallet_balance: wallet?.balance ?? 0,
        subscription_tier: wallet?.subscription_tier ?? "free",
        rbac_roles: userRoles,
        highest_role_position: userRoles[0]?.position ?? 0,
        agent_stats: includeStats ? stats : undefined,
      };
    });
  }

  let filtered = records;
  if (filters?.role && filters.role !== "all") {
    filtered = filtered.filter((u) => u.role === filters.role);
  }
  if (filters?.status === "active") {
    filtered = filtered.filter((u) => u.is_active);
  } else if (filters?.status === "suspended") {
    filtered = filtered.filter((u) => !u.is_active);
  }
  if (filters?.q?.trim()) {
    const q = filters.q.toLowerCase().trim();
    filtered = filtered.filter((u) =>
      [u.full_name, u.email ?? "", u.company_name ?? "", u.agent_code ?? "", u.phone ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  const roleRank = (r: UserRole) => (r === "admin" ? 0 : r === "agent" ? 1 : r === "buyer" ? 2 : 3);
  return filtered.sort((a, b) => {
    if (b.highest_role_position !== a.highest_role_position) {
      return b.highest_role_position - a.highest_role_position;
    }
    if (roleRank(a.role) !== roleRank(b.role)) {
      return roleRank(a.role) - roleRank(b.role);
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export async function listActiveAgents(): Promise<ActiveAgentOption[]> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, agent_code, phone")
      .eq("role", "agent")
      .eq("is_active", true)
      .order("full_name", { ascending: true });
    return (data ?? []).map((row) => ({
      id: String(row.id),
      full_name: String(row.full_name),
      agent_code: (row.agent_code as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
    }));
  }
  if (!isDemoModeEnabled()) return [];
  return getDemoStore()
    .profiles.filter((p) => p.role === "agent" && p.is_active !== false)
    .map((p) => ({
      id: p.id,
      full_name: p.full_name,
      agent_code: p.agent_code ?? null,
      phone: p.phone ?? null,
    }));
}

export async function createAdminManagedUser(params: {
  fullName: string;
  email: string;
  password?: string;
  companyName?: string | null;
  phone?: string | null;
  role: UserRole;
  rbacRoleIds?: string[];
  actorId: string;
}): Promise<{ ok: true; user: AdminUserRecord } | { ok: false; status: number; message: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.fullName.trim();
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const tempPassword = params.password || `${crypto.randomUUID()}Aa1!`;

    const { data: createdAuth, error: authErr } = await supabase.auth.admin.createUser({
      email: cleanEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: {
        full_name: cleanName,
        company_name: params.companyName?.trim() || null,
        phone: params.phone?.trim() || null,
        role: params.role === "admin" ? "vendor" : params.role,
      },
    });

    if (authErr || !createdAuth?.user) {
      const msg = authErr?.message || "Could not create auth user.";
      const isDup = msg.toLowerCase().includes("already") || msg.toLowerCase().includes("exists");
      return { ok: false, status: isDup ? 409 : 400, message: msg };
    }

    const userId = createdAuth.user.id;
    const agentCode =
      params.role === "agent"
        ? `UIX-AGT-${String(Date.now()).slice(-4)}`
        : null;

    await supabase.from("profiles").upsert(
      {
        id: userId,
        role: params.role,
        full_name: cleanName,
        company_name: params.companyName?.trim() || null,
        phone: params.phone?.trim() || null,
        agent_code: agentCode,
        is_active: true,
      },
      { onConflict: "id" }
    );

    await supabase.from("credit_wallets").upsert(
      { user_id: userId, balance: 0, subscription_tier: "free" },
      { onConflict: "user_id", ignoreDuplicates: true }
    );

    if (params.rbacRoleIds && params.rbacRoleIds.length > 0) {
      try {
        await supabase.from("user_rbac_roles").upsert(
          params.rbacRoleIds.map((roleId) => ({
            user_id: userId,
            role_id: roleId,
            assigned_by: params.actorId,
            assigned_at: now,
          })),
          { onConflict: "user_id,role_id", ignoreDuplicates: true }
        );
      } catch {
        // Non-fatal if migration 0006 not applied
      }
    }

    const users = await listAdminUsers();
    const created = users.find((u) => u.id === userId);
    if (!created) {
      return { ok: false, status: 500, message: "User created but could not reload profile." };
    }
    return { ok: true, user: created };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  if (store.profiles.some((p) => p.email?.toLowerCase() === cleanEmail)) {
    return { ok: false, status: 409, message: `An account with email "${cleanEmail}" already exists.` };
  }

  const id = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const existingAgentNums = store.profiles.filter((p) => p.role === "agent").length;
  const agentCode =
    params.role === "agent"
      ? `UIX-AGT-${String(existingAgentNums + 10).padStart(2, "0")}`
      : null;

  store.profiles.unshift({
    id,
    email: cleanEmail,
    full_name: cleanName,
    company_name: params.companyName?.trim() || null,
    phone: params.phone?.trim() || null,
    agent_code: agentCode,
    role: params.role,
    is_active: true,
    created_at: now,
  });

  store.wallets.push({
    user_id: id,
    balance: 0,
    subscription_tier: "free",
    subscription_expires_at: null,
    updated_at: now,
  });

  if (params.rbacRoleIds && params.rbacRoleIds.length > 0) {
    for (const roleId of Array.from(new Set(params.rbacRoleIds))) {
      store.userRoleAssignments.push({
        user_id: id,
        role_id: roleId,
        assigned_by: params.actorId,
        assigned_at: now,
      });
    }
  }

  const users = await listAdminUsers();
  const created = users.find((u) => u.id === id)!;
  return { ok: true, user: created };
}

export async function updateAdminManagedUser(params: {
  id: string;
  fullName?: string;
  companyName?: string | null;
  phone?: string | null;
  role?: UserRole;
  agentCode?: string | null;
  isActive?: boolean;
  rbacRoleIds?: string[];
  actorId: string;
}): Promise<{ ok: true; user: AdminUserRecord } | { ok: false; status: number; message: string }> {
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", params.id)
      .maybeSingle();
    if (!existing) {
      return { ok: false, status: 404, message: "User not found." };
    }

    const patch: Record<string, unknown> = {};
    if (params.fullName !== undefined) patch.full_name = params.fullName.trim();
    if (params.companyName !== undefined) patch.company_name = params.companyName?.trim() || null;
    if (params.phone !== undefined) patch.phone = params.phone?.trim() || null;
    if (params.role !== undefined) patch.role = params.role;
    if (params.isActive !== undefined) patch.is_active = params.isActive;
    if (params.agentCode !== undefined) {
      patch.agent_code = params.agentCode?.trim() || null;
    } else if (params.role === "agent" && !existing.agent_code) {
      patch.agent_code = `UIX-AGT-${String(Date.now()).slice(-4)}`;
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await supabase.from("profiles").update(patch).eq("id", params.id);
      if (error) return { ok: false, status: 500, message: error.message };
    }

    if (params.isActive !== undefined) {
      try {
        await supabase.auth.admin.updateUserById(params.id, {
          ban_duration: params.isActive ? "none" : "876000h",
        });
      } catch {
        // Non-fatal fallback; middleware & getCurrentSession enforce is_active
      }
    }

    if (params.rbacRoleIds !== undefined) {
      try {
        await supabase.from("user_rbac_roles").delete().eq("user_id", params.id);
        const uniqueIds = Array.from(new Set(params.rbacRoleIds));
        if (uniqueIds.length > 0) {
          await supabase.from("user_rbac_roles").insert(
            uniqueIds.map((roleId) => ({
              user_id: params.id,
              role_id: roleId,
              assigned_by: params.actorId,
              assigned_at: now,
            }))
          );
        }
      } catch {
        // Non-fatal if migration 0006 not applied
      }
    }

    const users = await listAdminUsers();
    const updated = users.find((u) => u.id === params.id);
    if (!updated) return { ok: false, status: 404, message: "User not found after update." };
    return { ok: true, user: updated };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const profile = store.profiles.find((p) => p.id === params.id);
  if (!profile) return { ok: false, status: 404, message: "User not found." };

  if (params.fullName !== undefined) profile.full_name = params.fullName.trim();
  if (params.companyName !== undefined) profile.company_name = params.companyName?.trim() || null;
  if (params.phone !== undefined) profile.phone = params.phone?.trim() || null;
  if (params.role !== undefined) profile.role = params.role;
  if (params.isActive !== undefined) profile.is_active = params.isActive;
  if (params.agentCode !== undefined) {
    profile.agent_code = params.agentCode?.trim() || null;
  } else if (params.role === "agent" && !profile.agent_code) {
    const existingAgentNums = store.profiles.filter((p) => p.role === "agent").length;
    profile.agent_code = `UIX-AGT-${String(existingAgentNums + 10).padStart(2, "0")}`;
  }

  if (params.rbacRoleIds !== undefined) {
    store.userRoleAssignments = store.userRoleAssignments.filter((a) => a.user_id !== params.id);
    for (const roleId of Array.from(new Set(params.rbacRoleIds))) {
      store.userRoleAssignments.push({
        user_id: params.id,
        role_id: roleId,
        assigned_by: params.actorId,
        assigned_at: now,
      });
    }
  }

  const users = await listAdminUsers();
  const updated = users.find((u) => u.id === params.id)!;
  return { ok: true, user: updated };
}

export async function updateInspectionRequest(params: {
  id: string;
  assignedAgentId?: string | null;
  status?: InspectionStatus;
  reportUrl?: string | null;
  checklistNotes?: string | null;
}): Promise<{ ok: true; inspection: InspectionRequest } | { ok: false; status: number; message: string }> {
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("inspection_requests")
      .select("id, status")
      .eq("id", params.id)
      .maybeSingle();
    if (!existing) {
      return { ok: false, status: 404, message: "Inspection request not found." };
    }

    const patch: Record<string, unknown> = { updated_at: now };
    if (params.assignedAgentId !== undefined) patch.assigned_agent_id = params.assignedAgentId;
    if (params.reportUrl !== undefined) patch.report_url = params.reportUrl?.trim() || null;
    if (params.checklistNotes !== undefined) patch.checklist_notes = params.checklistNotes?.trim() || null;

    if (params.status !== undefined) {
      patch.status = params.status;
    } else if (params.assignedAgentId && existing.status === "requested") {
      patch.status = "assigned";
    }

    const { error } = await supabase.from("inspection_requests").update(patch).eq("id", params.id);
    if (error) return { ok: false, status: 500, message: error.message };

    const all = await listInspections();
    const updated = all.find((i) => i.id === params.id);
    if (!updated) return { ok: false, status: 404, message: "Inspection not found after update." };
    return { ok: true, inspection: updated };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const ins = store.inspections.find((i) => i.id === params.id);
  if (!ins) return { ok: false, status: 404, message: "Inspection request not found." };

  if (params.assignedAgentId !== undefined) {
    ins.assigned_agent_id = params.assignedAgentId;
    if (params.assignedAgentId) {
      const ag = store.profiles.find((p) => p.id === params.assignedAgentId);
      ins.assigned_agent_name = ag?.full_name ?? null;
      ins.assigned_agent_code = ag?.agent_code ?? null;
    } else {
      ins.assigned_agent_name = null;
      ins.assigned_agent_code = null;
    }
  }
  if (params.reportUrl !== undefined) ins.report_url = params.reportUrl?.trim() || null;
  if (params.checklistNotes !== undefined) ins.checklist_notes = params.checklistNotes?.trim() || null;

  if (params.status !== undefined) {
    ins.status = params.status;
  } else if (params.assignedAgentId && ins.status === "requested") {
    ins.status = "assigned";
  }
  ins.updated_at = now;

  const all = await listInspections();
  const updated = all.find((i) => i.id === params.id)!;
  return { ok: true, inspection: updated };
}

// =============================================================================
// PHASE 3: FACTORY EDIT / DELETE & CONTACT COOLDOWN RESET
// =============================================================================

export interface UpdateFactoryAdminInput {
  id: string;
  registered_name?: string;
  entity_classification?: string;
  primary_sector?: string;
  industrial_cluster?: string;
  physical_address?: string | null;
  workforce_size?: string | null;
  website_or_fb?: string | null;
  core_products?: string;
  export_status?: string | null;
  moq_lead_time?: string | null;
  monthly_capacity?: string | null;
  certifications?: string[];
  machinery_observed?: string | null;
  raw_materials?: string | null;
  vendor_needs?: string[];
  power_roof_profile?: string | null;
  whatsapp_opt_in?: "Yes" | "No";
  status?: VerificationStatus;
  audit_notes?: string | null;
  gps_lat?: number | null;
  gps_lng?: number | null;
  contacts?: Array<{
    id: string;
    full_name: string;
    designation?: string | null;
    phone_e164: string;
    email?: string | null;
    is_whatsapp_active?: boolean;
  }>;
}

export async function updateFactoryAdmin(
  params: UpdateFactoryAdminInput
): Promise<{ ok: true; factory: FactoryWithContacts } | { ok: false; status: number; message: string }> {
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("factories")
      .select("id")
      .eq("id", params.id)
      .maybeSingle();
    if (!existing) {
      return { ok: false, status: 404, message: "Factory not found." };
    }

    const patch: Record<string, unknown> = { updated_at: now };
    if (params.registered_name !== undefined) patch.registered_name = params.registered_name.trim();
    if (params.entity_classification !== undefined) patch.entity_classification = params.entity_classification;
    if (params.primary_sector !== undefined) patch.primary_sector = params.primary_sector;
    if (params.industrial_cluster !== undefined) patch.industrial_cluster = params.industrial_cluster;
    if (params.physical_address !== undefined) patch.physical_address = params.physical_address?.trim() || null;
    if (params.workforce_size !== undefined) patch.workforce_size = params.workforce_size?.trim() || null;
    if (params.website_or_fb !== undefined) patch.website_or_fb = params.website_or_fb?.trim() || null;
    if (params.core_products !== undefined) patch.core_products = params.core_products.trim();
    if (params.export_status !== undefined) patch.export_status = params.export_status?.trim() || null;
    if (params.moq_lead_time !== undefined) patch.moq_lead_time = params.moq_lead_time?.trim() || null;
    if (params.monthly_capacity !== undefined) patch.monthly_capacity = params.monthly_capacity?.trim() || null;
    if (params.certifications !== undefined) patch.certifications = params.certifications;
    if (params.machinery_observed !== undefined) patch.machinery_observed = params.machinery_observed?.trim() || null;
    if (params.raw_materials !== undefined) patch.raw_materials = params.raw_materials?.trim() || null;
    if (params.vendor_needs !== undefined) patch.vendor_needs = params.vendor_needs;
    if (params.power_roof_profile !== undefined) patch.power_roof_profile = params.power_roof_profile?.trim() || null;
    if (params.whatsapp_opt_in !== undefined) patch.whatsapp_opt_in = params.whatsapp_opt_in;
    if (params.status !== undefined) patch.status = params.status;
    if (params.audit_notes !== undefined) patch.audit_notes = params.audit_notes?.trim() || null;
    if (params.gps_lat !== undefined) patch.gps_lat = params.gps_lat;
    if (params.gps_lng !== undefined) patch.gps_lng = params.gps_lng;

    const { error } = await supabase.from("factories").update(patch).eq("id", params.id);
    if (error) return { ok: false, status: 500, message: error.message };

    if (params.contacts && params.contacts.length > 0) {
      for (const c of params.contacts) {
        const contactPatch: Record<string, unknown> = {
          full_name: c.full_name.trim(),
          designation: c.designation?.trim() || null,
          phone_e164: c.phone_e164.trim(),
          email: c.email?.trim() || null,
        };
        if (typeof c.is_whatsapp_active === "boolean") {
          contactPatch.is_whatsapp_active = c.is_whatsapp_active;
        }
        await supabase
          .from("factory_contacts")
          .update(contactPatch)
          .eq("id", c.id)
          .eq("factory_id", params.id);
      }
    }

    const list = await listFactories({ status: "all", includeEvidence: true }, { userId: null, role: "admin" });
    const updated = list.find((f) => f.id === params.id);
    if (!updated) return { ok: false, status: 404, message: "Factory not found after update." };
    return { ok: true, factory: updated };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const factory = store.factories.find((f) => f.id === params.id);
  if (!factory) return { ok: false, status: 404, message: "Factory not found." };

  if (params.registered_name !== undefined) factory.registered_name = params.registered_name.trim();
  if (params.entity_classification !== undefined) factory.entity_classification = params.entity_classification;
  if (params.primary_sector !== undefined) factory.primary_sector = params.primary_sector;
  if (params.industrial_cluster !== undefined) factory.industrial_cluster = params.industrial_cluster;
  if (params.physical_address !== undefined) factory.physical_address = params.physical_address?.trim() || null;
  if (params.workforce_size !== undefined) factory.workforce_size = params.workforce_size?.trim() || null;
  if (params.website_or_fb !== undefined) factory.website_or_fb = params.website_or_fb?.trim() || null;
  if (params.core_products !== undefined) factory.core_products = params.core_products.trim();
  if (params.export_status !== undefined) factory.export_status = params.export_status?.trim() || null;
  if (params.moq_lead_time !== undefined) factory.moq_lead_time = params.moq_lead_time?.trim() || null;
  if (params.monthly_capacity !== undefined) factory.monthly_capacity = params.monthly_capacity?.trim() || null;
  if (params.certifications !== undefined) factory.certifications = params.certifications;
  if (params.machinery_observed !== undefined) factory.machinery_observed = params.machinery_observed?.trim() || null;
  if (params.raw_materials !== undefined) factory.raw_materials = params.raw_materials?.trim() || null;
  if (params.vendor_needs !== undefined) factory.vendor_needs = params.vendor_needs;
  if (params.power_roof_profile !== undefined) factory.power_roof_profile = params.power_roof_profile?.trim() || null;
  if (params.whatsapp_opt_in !== undefined) factory.whatsapp_opt_in = params.whatsapp_opt_in;
  if (params.status !== undefined) factory.status = params.status;
  if (params.audit_notes !== undefined) factory.audit_notes = params.audit_notes?.trim() || null;
  if (params.gps_lat !== undefined) factory.gps_lat = params.gps_lat;
  if (params.gps_lng !== undefined) factory.gps_lng = params.gps_lng;
  factory.updated_at = now;

  if (params.contacts && params.contacts.length > 0) {
    for (const c of params.contacts) {
      const target = store.contacts.find((item) => item.id === c.id && item.factory_id === params.id);
      if (target) {
        target.full_name = c.full_name.trim();
        target.designation = c.designation?.trim() || null;
        target.phone_e164 = c.phone_e164.trim();
        target.email = c.email?.trim() || null;
        if (typeof c.is_whatsapp_active === "boolean") {
          target.is_whatsapp_active = c.is_whatsapp_active;
        }
      }
    }
  }

  return {
    ok: true,
    factory: hydrateFactory(store, factory, null, "admin", true),
  };
}

export async function deleteFactoryAdmin(
  factoryId: string
): Promise<{ ok: true; factoryCode: string; registeredName: string } | { ok: false; status: number; message: string }> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("factories")
      .select("id, factory_code, registered_name")
      .eq("id", factoryId)
      .maybeSingle();
    if (!existing) {
      return { ok: false, status: 404, message: "Factory not found." };
    }

    // Remove dependent rows referencing factories(id) without ON DELETE CASCADE
    await Promise.all([
      supabase.from("agent_payouts").delete().eq("factory_id", factoryId),
      supabase.from("contact_unlocks").delete().eq("factory_id", factoryId),
      supabase.from("inspection_requests").delete().eq("factory_id", factoryId),
    ]);

    const { error } = await supabase.from("factories").delete().eq("id", factoryId);
    if (error) return { ok: false, status: 500, message: error.message };

    return {
      ok: true,
      factoryCode: String(existing.factory_code),
      registeredName: String(existing.registered_name),
    };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const idx = store.factories.findIndex((f) => f.id === factoryId);
  if (idx === -1) {
    return { ok: false, status: 404, message: "Factory not found." };
  }
  const [removed] = store.factories.splice(idx, 1);
  store.contacts = store.contacts.filter((c) => c.factory_id !== factoryId);
  store.evidence = store.evidence.filter((e) => e.factory_id !== factoryId);
  store.payouts = store.payouts.filter((p) => p.factory_id !== factoryId);
  store.unlocks = store.unlocks.filter((u) => u.factory_id !== factoryId);
  store.whatsappLogs = store.whatsappLogs.filter((w) => w.factory_id !== factoryId);
  store.inspections = store.inspections.filter((i) => i.factory_id !== factoryId);

  return {
    ok: true,
    factoryCode: removed.factory_code,
    registeredName: removed.registered_name,
  };
}

export async function resetContactCooldown(contactId: string): Promise<
  | {
      ok: true;
      contact: {
        id: string;
        factory_id: string;
        full_name: string;
        purpose: ContactPurpose;
        unlock_count_30d: number;
      };
    }
  | { ok: false; status: number; message: string }
> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("factory_contacts")
      .update({ unlock_count_30d: 0 })
      .eq("id", contactId)
      .select("id, factory_id, full_name, purpose, unlock_count_30d")
      .maybeSingle();

    if (error) return { ok: false, status: 500, message: error.message };
    if (!data) return { ok: false, status: 404, message: "Contact not found." };
    return {
      ok: true,
      contact: {
        id: String(data.id),
        factory_id: String(data.factory_id),
        full_name: String(data.full_name),
        purpose: data.purpose as ContactPurpose,
        unlock_count_30d: Number(data.unlock_count_30d ?? 0),
      },
    };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const contact = store.contacts.find((c) => c.id === contactId);
  if (!contact) return { ok: false, status: 404, message: "Contact not found." };
  contact.unlock_count_30d = 0;

  return {
    ok: true,
    contact: {
      id: contact.id,
      factory_id: contact.factory_id,
      full_name: contact.full_name,
      purpose: contact.purpose,
      unlock_count_30d: contact.unlock_count_30d,
    },
  };
}

// =============================================================================
// PHASE 4: PLATFORM SETTINGS, BILLING OVERVIEW & ADMIN WALLET ADJUSTMENTS
// =============================================================================

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  agent_payout_bdt: AGENT_PAYOUT_PER_VISIT_BDT,
  inspection_payout_bdt: 1500,
  vendor_spam_cap_30d: VENDOR_SPAM_CAP_30D,
  max_gps_accuracy_m: 150,
  duplicate_radius_m: 50,
  phone_audit_sample_pct: 10,
  whatsapp_refresh_days: 60,
  inspection_fee_usd: 199,
  broker_risk_alert_threshold: 0.5,
  updated_by: null,
  updated_at: new Date().toISOString(),
};

export async function getPlatformSettings(): Promise<PlatformSettings> {
  if (isSupabaseAdminConfigured()) {
    try {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error || !data) {
        return { ...DEFAULT_PLATFORM_SETTINGS };
      }
      return {
        agent_payout_bdt: Number(data.agent_payout_bdt ?? DEFAULT_PLATFORM_SETTINGS.agent_payout_bdt),
        inspection_payout_bdt: Number(
          data.inspection_payout_bdt ?? DEFAULT_PLATFORM_SETTINGS.inspection_payout_bdt
        ),
        vendor_spam_cap_30d: Number(data.vendor_spam_cap_30d ?? DEFAULT_PLATFORM_SETTINGS.vendor_spam_cap_30d),
        max_gps_accuracy_m: Number(data.max_gps_accuracy_m ?? DEFAULT_PLATFORM_SETTINGS.max_gps_accuracy_m),
        duplicate_radius_m: Number(data.duplicate_radius_m ?? DEFAULT_PLATFORM_SETTINGS.duplicate_radius_m),
        phone_audit_sample_pct: Number(data.phone_audit_sample_pct ?? DEFAULT_PLATFORM_SETTINGS.phone_audit_sample_pct),
        whatsapp_refresh_days: Number(data.whatsapp_refresh_days ?? DEFAULT_PLATFORM_SETTINGS.whatsapp_refresh_days),
        inspection_fee_usd: Number(data.inspection_fee_usd ?? DEFAULT_PLATFORM_SETTINGS.inspection_fee_usd),
        broker_risk_alert_threshold: Number(
          data.broker_risk_alert_threshold ?? DEFAULT_PLATFORM_SETTINGS.broker_risk_alert_threshold
        ),
        updated_by: (data.updated_by as string | null) ?? null,
        updated_at: String(data.updated_at ?? new Date().toISOString()),
      };
    } catch {
      return { ...DEFAULT_PLATFORM_SETTINGS };
    }
  }
  if (!isDemoModeEnabled()) {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
  return { ...getDemoStore().platformSettings };
}

export async function updatePlatformSettings(
  patch: Partial<Omit<PlatformSettings, "updated_by" | "updated_at">>,
  actorId: string
): Promise<{ ok: true; settings: PlatformSettings } | { ok: false; status: number; message: string }> {
  const current = await getPlatformSettings();
  const now = new Date().toISOString();
  const next: PlatformSettings = {
    agent_payout_bdt: patch.agent_payout_bdt ?? current.agent_payout_bdt,
    inspection_payout_bdt: patch.inspection_payout_bdt ?? current.inspection_payout_bdt,
    vendor_spam_cap_30d: patch.vendor_spam_cap_30d ?? current.vendor_spam_cap_30d,
    max_gps_accuracy_m: patch.max_gps_accuracy_m ?? current.max_gps_accuracy_m,
    duplicate_radius_m: patch.duplicate_radius_m ?? current.duplicate_radius_m,
    phone_audit_sample_pct: patch.phone_audit_sample_pct ?? current.phone_audit_sample_pct,
    whatsapp_refresh_days: patch.whatsapp_refresh_days ?? current.whatsapp_refresh_days,
    inspection_fee_usd: patch.inspection_fee_usd ?? current.inspection_fee_usd,
    broker_risk_alert_threshold:
      patch.broker_risk_alert_threshold ?? current.broker_risk_alert_threshold,
    updated_by: actorId,
    updated_at: now,
  };

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("platform_settings")
      .upsert(
        {
          id: 1,
          ...next,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    if (error || !data) {
      return {
        ok: false,
        status: isMissingTableError(error) ? 503 : 500,
        message: isMissingTableError(error)
          ? "platform_settings table missing. Apply supabase/migrations/0006_super_admin_features.sql first."
          : error?.message || "Failed to update settings.",
      };
    }
    return {
      ok: true,
      settings: {
        agent_payout_bdt: Number(data.agent_payout_bdt),
        inspection_payout_bdt: Number(
          data.inspection_payout_bdt ?? DEFAULT_PLATFORM_SETTINGS.inspection_payout_bdt
        ),
        vendor_spam_cap_30d: Number(data.vendor_spam_cap_30d),
        max_gps_accuracy_m: Number(data.max_gps_accuracy_m),
        duplicate_radius_m: Number(data.duplicate_radius_m),
        phone_audit_sample_pct: Number(data.phone_audit_sample_pct),
        whatsapp_refresh_days: Number(data.whatsapp_refresh_days),
        inspection_fee_usd: Number(data.inspection_fee_usd),
        broker_risk_alert_threshold: Number(data.broker_risk_alert_threshold),
        updated_by: (data.updated_by as string | null) ?? null,
        updated_at: String(data.updated_at),
      },
    };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  store.platformSettings = next;
  return { ok: true, settings: { ...next } };
}

export async function getAdminBillingOverview(): Promise<AdminBillingOverview> {
  const settings = await getPlatformSettings();
  const spamCap30d = settings.vendor_spam_cap_30d;

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [
      { data: profRows },
      { data: walletRows },
      { data: txRows },
      { data: unlockRows },
      { data: contactRows },
      { data: inspRows },
    ] = await Promise.all([
      supabase.from("profiles").select("id, full_name, role, company_name, is_active"),
      supabase.from("credit_wallets").select("*"),
      supabase.from("credit_transactions").select("*").order("created_at", { ascending: false }).limit(100),
      supabase
        .from("contact_unlocks")
        .select(
          "*, factories(factory_code, registered_name, primary_sector, industrial_cluster), factory_contacts(purpose, full_name, designation, phone_e164, email, is_whatsapp_active)"
        )
        .order("unlocked_at", { ascending: false })
        .limit(100),
      supabase
        .from("factory_contacts")
        .select("id, factory_id, full_name, designation, purpose, unlock_count_30d, factories(factory_code, registered_name)")
        .eq("purpose", "procurement_vendor")
        .gt("unlock_count_30d", 0)
        .order("unlock_count_30d", { ascending: false })
        .limit(50),
      supabase.from("inspection_requests").select("amount_usd, status"),
    ]);

    const emailMap = new Map<string, string>();
    try {
      const { data: authUsersData } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      for (const u of authUsersData?.users ?? []) {
        if (u.email) emailMap.set(u.id, u.email);
      }
    } catch {
      // Non-fatal
    }

    const profMap = new Map(
      (profRows ?? []).map((p) => [
        String(p.id),
        {
          id: String(p.id),
          full_name: String(p.full_name),
          role: p.role as UserRole,
          company_name: (p.company_name as string | null) ?? null,
          is_active: p.is_active !== false,
        },
      ])
    );

    const walletMap = new Map((walletRows ?? []).map((w) => [String(w.user_id), w]));

    const wallets: AdminWalletRow[] = Array.from(profMap.values()).map((p) => {
      const w = walletMap.get(p.id);
      return {
        user_id: p.id,
        full_name: p.full_name,
        email: emailMap.get(p.id),
        role: p.role,
        company_name: p.company_name,
        is_active: p.is_active,
        balance: Number(w?.balance ?? 0),
        subscription_tier: String(w?.subscription_tier ?? "free"),
        subscription_expires_at: (w?.subscription_expires_at as string | null) ?? null,
        updated_at: String(w?.updated_at ?? new Date().toISOString()),
      };
    });

    const transactions: AdminTransactionRow[] = (txRows ?? []).map((t) => {
      const u = profMap.get(String(t.user_id));
      return {
        ...(t as CreditTransaction),
        amount: Number(t.amount ?? 0),
        credits_delta: Number(t.credits_delta ?? 0),
        user_name: u?.full_name ?? "Unknown User",
        user_role: u?.role ?? "vendor",
      };
    });

    const unlocks: AdminUnlockRow[] = ((unlockRows ?? []) as Array<Record<string, unknown>>).map((row) => {
      const f = row.factories as Record<string, string> | null;
      const c = row.factory_contacts as Record<string, string | boolean | null> | null;
      const u = profMap.get(String(row.user_id));
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        user_name: u?.full_name ?? "Unknown User",
        user_role: u?.role ?? "vendor",
        factory_id: String(row.factory_id),
        factory_code: f?.factory_code ?? "",
        factory_name: f?.registered_name ?? "",
        primary_sector: f?.primary_sector ?? "",
        industrial_cluster: f?.industrial_cluster ?? "",
        contact_id: String(row.contact_id),
        purpose: (c?.purpose as ContactPurpose) ?? "procurement_vendor",
        full_name: String(c?.full_name ?? ""),
        designation: (c?.designation as string) ?? null,
        phone_e164: String(c?.phone_e164 ?? ""),
        email: (c?.email as string) ?? null,
        is_whatsapp_active: Boolean(c?.is_whatsapp_active),
        credits_spent: Number(row.credits_spent ?? 1),
        unlocked_at: String(row.unlocked_at),
      };
    });

    const cooldownContacts: AdminCooldownContactRow[] = ((contactRows ?? []) as Array<Record<string, unknown>>).map(
      (row) => {
        const f = row.factories as { factory_code?: string; registered_name?: string } | null;
        return {
          id: String(row.id),
          factory_id: String(row.factory_id),
          factory_code: f?.factory_code ?? "",
          factory_name: f?.registered_name ?? "",
          full_name: String(row.full_name ?? ""),
          designation: (row.designation as string | null) ?? null,
          purpose: row.purpose as ContactPurpose,
          unlock_count_30d: Number(row.unlock_count_30d ?? 0),
        };
      }
    );

    const inspectionsRevenueUsd = (inspRows ?? [])
      .filter((i) => i.status !== "cancelled")
      .reduce((s, i) => s + Number(i.amount_usd ?? 0), 0);
    const revenueBdt = transactions
      .filter((t) => t.currency === "BDT")
      .reduce((s, t) => s + t.amount, 0);
    const revenueUsd = transactions
      .filter((t) => t.currency === "USD")
      .reduce((s, t) => s + t.amount, 0);
    const creditsIssued = transactions
      .filter((t) => t.credits_delta > 0)
      .reduce((s, t) => s + t.credits_delta, 0);
    const creditsConsumed = transactions
      .filter((t) => t.credits_delta < 0)
      .reduce((s, t) => s + Math.abs(t.credits_delta), 0);
    const activeProSubscriptions = wallets.filter((w) => w.subscription_tier !== "free").length;
    const cooldownCappedCount = cooldownContacts.filter((c) => c.unlock_count_30d >= spamCap30d).length;

    return {
      summary: {
        revenueBdt,
        revenueUsd: revenueUsd + inspectionsRevenueUsd,
        inspectionsRevenueUsd,
        creditsIssued,
        creditsConsumed,
        activeProSubscriptions,
        totalUnlocks: unlocks.length,
        cooldownCappedCount,
      },
      wallets,
      transactions,
      unlocks,
      cooldownContacts,
      spamCap30d,
    };
  }

  if (!isDemoModeEnabled()) {
    return {
      summary: {
        revenueBdt: 0,
        revenueUsd: 0,
        inspectionsRevenueUsd: 0,
        creditsIssued: 0,
        creditsConsumed: 0,
        activeProSubscriptions: 0,
        totalUnlocks: 0,
        cooldownCappedCount: 0,
      },
      wallets: [],
      transactions: [],
      unlocks: [],
      cooldownContacts: [],
      spamCap30d,
    };
  }

  const store = getDemoStore();
  const profMap = new Map(store.profiles.map((p) => [p.id, p]));

  const wallets: AdminWalletRow[] = store.profiles.map((p) => {
    const w = store.wallets.find((item) => item.user_id === p.id);
    return {
      user_id: p.id,
      full_name: p.full_name,
      email: p.email,
      role: p.role,
      company_name: p.company_name ?? null,
      is_active: p.is_active !== false,
      balance: w?.balance ?? 0,
      subscription_tier: w?.subscription_tier ?? "free",
      subscription_expires_at: w?.subscription_expires_at ?? null,
      updated_at: w?.updated_at ?? p.created_at,
    };
  });

  const transactions: AdminTransactionRow[] = store.transactions.slice(0, 100).map((t) => {
    const u = profMap.get(t.user_id);
    return {
      ...t,
      user_name: u?.full_name ?? "Unknown User",
      user_role: u?.role ?? "vendor",
    };
  });

  const unlocks: AdminUnlockRow[] = store.unlocks
    .slice(0, 100)
    .map((u) => {
      const f = store.factories.find((item) => item.id === u.factory_id);
      const c = store.contacts.find((item) => item.id === u.contact_id);
      const prof = profMap.get(u.user_id);
      if (!f || !c) return null;
      return {
        id: u.id,
        user_id: u.user_id,
        user_name: prof?.full_name ?? "Unknown User",
        user_role: prof?.role ?? "vendor",
        factory_id: f.id,
        factory_code: f.factory_code,
        factory_name: f.registered_name,
        primary_sector: f.primary_sector,
        industrial_cluster: f.industrial_cluster,
        contact_id: c.id,
        purpose: c.purpose,
        full_name: c.full_name,
        designation: c.designation,
        phone_e164: c.phone_e164,
        email: c.email,
        is_whatsapp_active: c.is_whatsapp_active,
        credits_spent: u.credits_spent,
        unlocked_at: u.unlocked_at,
      };
    })
    .filter((x): x is AdminUnlockRow => x !== null);

  const cooldownContacts: AdminCooldownContactRow[] = store.contacts
    .filter((c) => c.purpose === "procurement_vendor" && c.unlock_count_30d > 0)
    .sort((a, b) => b.unlock_count_30d - a.unlock_count_30d)
    .slice(0, 50)
    .map((c) => {
      const f = store.factories.find((item) => item.id === c.factory_id);
      return {
        id: c.id,
        factory_id: c.factory_id,
        factory_code: f?.factory_code ?? "",
        factory_name: f?.registered_name ?? "",
        full_name: c.full_name,
        designation: c.designation,
        purpose: c.purpose,
        unlock_count_30d: c.unlock_count_30d,
      };
    });

  const inspectionsRevenueUsd = store.inspections
    .filter((i) => i.status !== "cancelled")
    .reduce((s, i) => s + i.amount_usd, 0);
  const revenueBdt = store.transactions
    .filter((t) => t.currency === "BDT")
    .reduce((s, t) => s + t.amount, 0);
  const revenueUsd = store.transactions
    .filter((t) => t.currency === "USD")
    .reduce((s, t) => s + t.amount, 0);
  const creditsIssued = store.transactions
    .filter((t) => t.credits_delta > 0)
    .reduce((s, t) => s + t.credits_delta, 0);
  const creditsConsumed = store.transactions
    .filter((t) => t.credits_delta < 0)
    .reduce((s, t) => s + Math.abs(t.credits_delta), 0);
  const activeProSubscriptions = wallets.filter((w) => w.subscription_tier !== "free").length;
  const cooldownCappedCount = cooldownContacts.filter((c) => c.unlock_count_30d >= spamCap30d).length;

  return {
    summary: {
      revenueBdt,
      revenueUsd: revenueUsd + inspectionsRevenueUsd,
      inspectionsRevenueUsd,
      creditsIssued,
      creditsConsumed,
      activeProSubscriptions,
      totalUnlocks: store.unlocks.length,
      cooldownCappedCount,
    },
    wallets,
    transactions,
    unlocks,
    cooldownContacts,
    spamCap30d,
  };
}

export async function adminAdjustUserWallet(params: {
  userId: string;
  creditsDelta: number;
  description: string;
  tier?: string | null;
  expiresInDays?: number | null;
  referenceId?: string;
}): Promise<
  | { ok: true; balance: number; subscription_tier: string; subscription_expires_at: string | null }
  | { ok: false; status: number; message: string }
> {
  const expiresAt = params.expiresInDays
    ? new Date(Date.now() + params.expiresInDays * 86400 * 1000).toISOString()
    : null;
  const ref = params.referenceId || `admin-adj-${params.userId}-${Date.now()}`;

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("admin_adjust_user_wallet", {
      p_user_id: params.userId,
      p_credits_delta: params.creditsDelta,
      p_description: params.description.trim(),
      p_reference: ref,
      p_tier: params.tier ?? null,
      p_expires_at: expiresAt,
    });
    if (error) {
      return { ok: false, status: 500, message: error.message };
    }
    const payload = data as {
      ok?: boolean;
      error?: string;
      message?: string;
      balance?: number;
      subscription_tier?: string;
      subscription_expires_at?: string | null;
    } | null;
    if (!payload?.ok) {
      return {
        ok: false,
        status: payload?.error === "NEGATIVE_BALANCE" ? 400 : 500,
        message: payload?.message || "Wallet adjustment failed.",
      };
    }
    return {
      ok: true,
      balance: Number(payload.balance ?? 0),
      subscription_tier: String(payload.subscription_tier ?? "free"),
      subscription_expires_at: payload.subscription_expires_at ?? null,
    };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const profile = store.profiles.find((p) => p.id === params.userId);
  if (!profile) {
    return { ok: false, status: 404, message: "User not found." };
  }

  const now = new Date().toISOString();
  let wallet = store.wallets.find((w) => w.user_id === params.userId);
  if (!wallet) {
    wallet = {
      user_id: params.userId,
      balance: 0,
      subscription_tier: "free",
      subscription_expires_at: null,
      updated_at: now,
    };
    store.wallets.push(wallet);
  }

  const nextBalance = wallet.balance + params.creditsDelta;
  if (nextBalance < 0) {
    return {
      ok: false,
      status: 400,
      message: "Adjustment would result in a negative credit balance.",
    };
  }

  wallet.balance = nextBalance;
  if (params.tier) {
    wallet.subscription_tier = params.tier;
    if (params.tier === "free") {
      wallet.subscription_expires_at = null;
    } else if (expiresAt) {
      wallet.subscription_expires_at = expiresAt;
    }
  } else if (expiresAt) {
    wallet.subscription_expires_at = expiresAt;
  }
  wallet.updated_at = now;

  store.transactions.unshift({
    id: `txn-adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: params.userId,
    gateway: "system_grant",
    reference_id: ref,
    currency: "CREDITS",
    amount: 0,
    credits_delta: params.creditsDelta,
    description: params.description.trim(),
    created_at: now,
  });

  return {
    ok: true,
    balance: wallet.balance,
    subscription_tier: wallet.subscription_tier,
    subscription_expires_at: wallet.subscription_expires_at,
  };
}

// =============================================================================
// FIELD AGENT CONSOLE: DASHBOARD, SUBMISSIONS, RADAR, INSPECTIONS & PROFILE
// =============================================================================

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

function dhakaDateKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function computeStreakDays(isoDates: string[]): number {
  const days = new Set(isoDates.map((d) => dhakaDateKey(d)));
  if (days.size === 0) return 0;
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const key = dhakaDateKey(cursor.toISOString());
    if (days.has(key)) {
      streak++;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getAgentProfile(userId: string): Promise<Profile | null> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (!data) return null;
    return data as Profile;
  }
  if (!isDemoModeEnabled()) return null;
  const store = getDemoStore();
  return store.profiles.find((p) => p.id === userId) ?? null;
}

export async function updateAgentProfile(
  userId: string,
  patch: {
    full_name?: string;
    phone?: string | null;
    primary_cluster?: string | null;
    payout_method?: PayoutMethod | null;
    payout_account?: string | null;
    payout_account_name?: string | null;
    daily_visit_target?: number;
  }
): Promise<{ ok: true; profile: Profile } | { ok: false; status: number; message: string }> {
  // Strictly whitelist mutable self-service fields (never role, is_active, or agent_code)
  const safePatch: Record<string, unknown> = {};
  if (patch.full_name !== undefined) safePatch.full_name = patch.full_name.trim();
  if (patch.phone !== undefined) safePatch.phone = patch.phone ? patch.phone.trim() : null;
  if (patch.primary_cluster !== undefined)
    safePatch.primary_cluster = patch.primary_cluster ? patch.primary_cluster.trim() : null;
  if (patch.payout_method !== undefined) safePatch.payout_method = patch.payout_method ?? null;
  if (patch.payout_account !== undefined)
    safePatch.payout_account = patch.payout_account ? patch.payout_account.trim() : null;
  if (patch.payout_account_name !== undefined)
    safePatch.payout_account_name = patch.payout_account_name
      ? patch.payout_account_name.trim()
      : null;
  if (patch.daily_visit_target !== undefined)
    safePatch.daily_visit_target = Math.max(1, Math.min(50, Math.round(patch.daily_visit_target)));

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("profiles")
      .update(safePatch)
      .eq("id", userId)
      .select("*")
      .single();
    if (error || !data) {
      return { ok: false, status: 500, message: error?.message || "Could not update profile." };
    }
    return { ok: true, profile: data as Profile };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const profile = store.profiles.find((p) => p.id === userId);
  if (!profile) {
    return { ok: false, status: 404, message: "Profile not found." };
  }
  Object.assign(profile, safePatch);
  return { ok: true, profile: { ...profile } };
}

export async function getAgentNavCounts(agentId: string): Promise<AgentNavCounts> {
  if (isSupabaseAdminConfigured()) {
    try {
      const supabase = createSupabaseAdminClient();
      const [inspRes, revRes, heldRes] = await Promise.all([
        supabase
          .from("inspection_requests")
          .select("*", { count: "exact", head: true })
          .eq("assigned_agent_id", agentId)
          .in("status", ["assigned", "in_progress"]),
        supabase
          .from("factories")
          .select("*", { count: "exact", head: true })
          .eq("submitted_by", agentId)
          .in("status", ["rejected", "needs_refresh"]),
        supabase
          .from("agent_payouts")
          .select("*", { count: "exact", head: true })
          .eq("agent_id", agentId)
          .eq("status", "held"),
      ]);
      return {
        openInspections: inspRes.count ?? 0,
        actionNeededSubmissions: revRes.count ?? 0,
        heldPayouts: heldRes.count ?? 0,
      };
    } catch {
      return { openInspections: 0, actionNeededSubmissions: 0, heldPayouts: 0 };
    }
  }
  if (!isDemoModeEnabled()) {
    return { openInspections: 0, actionNeededSubmissions: 0, heldPayouts: 0 };
  }
  const store = getDemoStore();
  return {
    openInspections: store.inspections.filter(
      (i) => i.assigned_agent_id === agentId && (i.status === "assigned" || i.status === "in_progress")
    ).length,
    actionNeededSubmissions: store.factories.filter(
      (f) =>
        f.submitted_by === agentId && (f.status === "rejected" || f.status === "needs_refresh")
    ).length,
    heldPayouts: store.payouts.filter((p) => p.agent_id === agentId && p.status === "held").length,
  };
}

export async function listAgentSubmissions(agentId: string): Promise<{
  factories: FactoryWithContacts[];
  proposals: TaxonomyOption[];
}> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const [{ data: fRows }, { data: taxRows }] = await Promise.all([
      supabase
        .from("factories")
        .select("*")
        .eq("submitted_by", agentId)
        .order("updated_at", { ascending: false }),
      supabase
        .from("taxonomy_options")
        .select("*")
        .eq("proposed_by", agentId)
        .order("created_at", { ascending: false }),
    ]);
    const factories = (fRows ?? []) as Factory[];
    const factoryIds = factories.map((f) => f.id);
    const { data: contactRows } =
      factoryIds.length > 0
        ? await supabase.from("factory_contacts").select("*").in("factory_id", factoryIds)
        : { data: [] as Array<Record<string, unknown>> };
    const { data: evRows } =
      factoryIds.length > 0
        ? await supabase.from("factory_evidence").select("*").in("factory_id", factoryIds)
        : { data: [] as Array<Record<string, unknown>> };

    const hydrated: FactoryWithContacts[] = factories.map((f) => ({
      ...f,
      contacts: (contactRows ?? [])
        .filter((c) => c.factory_id === f.id)
        .map((c) => ({
          id: String(c.id),
          factory_id: String(c.factory_id),
          purpose: c.purpose as ContactPurpose,
          full_name: String(c.full_name),
          designation: (c.designation as string | null) ?? null,
          phone_display: String(c.phone_e164),
          email_display: (c.email as string | null) ?? null,
          is_whatsapp_active: Boolean(c.is_whatsapp_active),
          unlock_count_30d: Number(c.unlock_count_30d ?? 0),
          is_unlocked: true,
          in_cooldown: false,
        })),
      evidence: (evRows ?? [])
        .filter((ev) => ev.factory_id === f.id)
        .map((ev) => ({
          id: String(ev.id),
          factory_id: String(ev.factory_id),
          evidence_type: ev.evidence_type as "gate_photo" | "floor_photo" | "visiting_card" | "certificate",
          storage_path: String(ev.storage_path),
          ocr_raw_text: (ev.ocr_raw_text as string | null) ?? null,
          captured_at: String(ev.captured_at),
        })),
    }));

    return { factories: hydrated, proposals: (taxRows ?? []) as TaxonomyOption[] };
  }

  if (!isDemoModeEnabled()) {
    return { factories: [], proposals: [] };
  }

  const store = getDemoStore();
  const mine = store.factories
    .filter((f) => f.submitted_by === agentId)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .map((f) => hydrateFactory(store, f, agentId, "admin", true));
  const proposals = store.taxonomyOptions
    .filter((t) => t.proposed_by === agentId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return { factories: mine, proposals };
}

export async function getAgentFactoryForRevision(
  factoryId: string,
  agentId: string,
  isAdmin = false
): Promise<AgentRevisionFactory | null> {
  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: f } = await supabase
      .from("factories")
      .select("*")
      .eq("id", factoryId)
      .maybeSingle();
    if (!f) return null;
    const allowed =
      isAdmin ||
      (f.submitted_by === agentId &&
        (f.status === "rejected" || f.status === "needs_refresh")) ||
      f.status === "needs_refresh";
    if (!allowed) return null;
    const { data: contacts } = await supabase
      .from("factory_contacts")
      .select("*")
      .eq("factory_id", factoryId);
    const comm = (contacts ?? []).find((c) => c.purpose === "commercial_export");
    const proc = (contacts ?? []).find((c) => c.purpose === "procurement_vendor");
    return {
      id: f.id,
      factory_code: f.factory_code,
      registered_name: f.registered_name,
      entity_classification: f.entity_classification,
      primary_sector: f.primary_sector,
      industrial_cluster: f.industrial_cluster,
      physical_address: f.physical_address ?? "",
      workforce_size: f.workforce_size ?? "250 - 500",
      website_or_fb: f.website_or_fb ?? "",
      gps_lat: f.gps_lat,
      gps_lng: f.gps_lng,
      gps_accuracy_m: f.gps_accuracy_m,
      core_products: f.core_products,
      export_status: f.export_status ?? "Direct Exporter (80%+)",
      export_markets: f.export_markets ?? [],
      moq_lead_time: f.moq_lead_time ?? "",
      monthly_capacity: f.monthly_capacity ?? "",
      certifications: f.certifications ?? [],
      machinery_observed: f.machinery_observed ?? "",
      raw_materials: f.raw_materials ?? "",
      vendor_needs: f.vendor_needs ?? [],
      power_roof_profile: f.power_roof_profile ?? "",
      whatsapp_opt_in: f.whatsapp_opt_in === "Yes" ? "Yes" : "No",
      status: f.status,
      audit_notes: f.audit_notes ?? null,
      revision_count: Number(f.revision_count ?? 0),
      commercial_contact: {
        name: comm?.full_name ?? "",
        designation: comm?.designation ?? "Head of Merchandising",
        phone: comm?.phone_e164 ?? "+8801",
        email: comm?.email ?? "",
      },
      procurement_contact: {
        name: proc?.full_name ?? "",
        designation: proc?.designation ?? "Procurement Manager",
        phone: proc?.phone_e164 ?? "+8801",
        email: proc?.email ?? "",
      },
    };
  }

  if (!isDemoModeEnabled()) return null;
  const store = getDemoStore();
  const f = store.factories.find((x) => x.id === factoryId);
  if (!f) return null;
  const allowed =
    isAdmin ||
    (f.submitted_by === agentId && (f.status === "rejected" || f.status === "needs_refresh")) ||
    f.status === "needs_refresh";
  if (!allowed) return null;

  const comm = store.contacts.find(
    (c) => c.factory_id === factoryId && c.purpose === "commercial_export"
  );
  const proc = store.contacts.find(
    (c) => c.factory_id === factoryId && c.purpose === "procurement_vendor"
  );

  return {
    id: f.id,
    factory_code: f.factory_code,
    registered_name: f.registered_name,
    entity_classification: f.entity_classification,
    primary_sector: f.primary_sector,
    industrial_cluster: f.industrial_cluster,
    physical_address: f.physical_address ?? "",
    workforce_size: f.workforce_size ?? "250 - 500",
    website_or_fb: f.website_or_fb ?? "",
    gps_lat: f.gps_lat,
    gps_lng: f.gps_lng,
    gps_accuracy_m: f.gps_accuracy_m,
    core_products: f.core_products,
    export_status: f.export_status ?? "Direct Exporter (80%+)",
    export_markets: [...f.export_markets],
    moq_lead_time: f.moq_lead_time ?? "",
    monthly_capacity: f.monthly_capacity ?? "",
    certifications: [...f.certifications],
    machinery_observed: f.machinery_observed ?? "",
    raw_materials: f.raw_materials ?? "",
    vendor_needs: [...f.vendor_needs],
    power_roof_profile: f.power_roof_profile ?? "",
    whatsapp_opt_in: f.whatsapp_opt_in === "Yes" ? "Yes" : "No",
    status: f.status,
    audit_notes: f.audit_notes ?? null,
    revision_count: f.revision_count ?? 0,
    commercial_contact: {
      name: comm?.full_name ?? "",
      designation: comm?.designation ?? "Head of Merchandising",
      phone: comm?.phone_e164 ?? "+8801",
      email: comm?.email ?? "",
    },
    procurement_contact: {
      name: proc?.full_name ?? "",
      designation: proc?.designation ?? "Procurement Manager",
      phone: proc?.phone_e164 ?? "+8801",
      email: proc?.email ?? "",
    },
  };
}

export async function resubmitAgentFactory(
  factoryId: string,
  input: SubmitFactoryInput,
  isAdmin = false
): Promise<{ ok: true; factory: Factory } | { ok: false; status: number; message: string }> {
  const settings = await getPlatformSettings();
  if (input.gps_accuracy_m > settings.max_gps_accuracy_m) {
    return {
      ok: false,
      status: 422,
      message: `GPS accuracy (±${Math.round(input.gps_accuracy_m)}m) exceeds the ${settings.max_gps_accuracy_m}m limit.`,
    };
  }

  const now = new Date().toISOString();
  const refreshDue = new Date(
    Date.now() + settings.whatsapp_refresh_days * 86400 * 1000
  ).toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("factories")
      .select("*")
      .eq("id", factoryId)
      .maybeSingle();
    if (!existing) return { ok: false, status: 404, message: "Factory not found." };
    const allowed =
      isAdmin ||
      (existing.submitted_by === input.submitted_by.id &&
        (existing.status === "rejected" || existing.status === "needs_refresh")) ||
      existing.status === "needs_refresh";
    if (!allowed) {
      return {
        ok: false,
        status: 403,
        message: "Only rejected or needs_refresh factories can be resubmitted.",
      };
    }

    const nextRevision = Number(existing.revision_count ?? 0) + 1;
    const { data: updated, error } = await supabase
      .from("factories")
      .update({
        registered_name: input.registered_name,
        entity_classification: input.entity_classification,
        primary_sector: input.primary_sector,
        industrial_cluster: input.industrial_cluster,
        physical_address: input.physical_address,
        workforce_size: input.workforce_size,
        website_or_fb: input.website_or_fb || null,
        gps_lat: input.gps_lat,
        gps_lng: input.gps_lng,
        gps_accuracy_m: Math.round(input.gps_accuracy_m),
        core_products: input.core_products,
        export_status: input.export_status,
        export_markets: input.export_markets,
        moq_lead_time: input.moq_lead_time,
        monthly_capacity: input.monthly_capacity,
        certifications: input.certifications,
        machinery_observed: input.machinery_observed || null,
        raw_materials: input.raw_materials || null,
        vendor_needs: input.vendor_needs,
        power_roof_profile: input.power_roof_profile || null,
        whatsapp_opt_in: input.whatsapp_opt_in,
        status: "pending_audit",
        revision_count: nextRevision,
        last_resubmitted_at: now,
        last_verified_at: now,
        next_refresh_due_at: refreshDue,
        submitted_by: input.submitted_by.id,
        updated_at: now,
      })
      .eq("id", factoryId)
      .select("*")
      .single();

    if (error || !updated) {
      return { ok: false, status: 500, message: error?.message || "Resubmission failed." };
    }

    // Update commercial & procurement contacts
    for (const [purpose, c] of [
      ["commercial_export", input.commercial_contact],
      ["procurement_vendor", input.procurement_contact],
    ] as const) {
      const { data: cRow } = await supabase
        .from("factory_contacts")
        .select("id")
        .eq("factory_id", factoryId)
        .eq("purpose", purpose)
        .maybeSingle();
      if (cRow) {
        await supabase
          .from("factory_contacts")
          .update({
            full_name: c.name,
            designation: c.designation,
            phone_e164: c.phone,
            email: c.email || null,
          })
          .eq("id", cRow.id);
      } else {
        await supabase.from("factory_contacts").insert({
          factory_id: factoryId,
          purpose,
          full_name: c.name,
          designation: c.designation,
          phone_e164: c.phone,
          email: c.email || null,
          is_whatsapp_active: input.whatsapp_opt_in === "Yes",
        });
      }
    }

    if (input.evidence_paths.length > 0) {
      await supabase.from("factory_evidence").insert(
        input.evidence_paths.map((ep) => ({
          factory_id: factoryId,
          evidence_type: ep.evidence_type,
          storage_path: ep.storage_path,
          captured_at: now,
        }))
      );
    }

    return { ok: true, factory: updated as Factory };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const factory = store.factories.find((f) => f.id === factoryId);
  if (!factory) return { ok: false, status: 404, message: "Factory not found." };
  const allowed =
    isAdmin ||
    (factory.submitted_by === input.submitted_by.id &&
      (factory.status === "rejected" || factory.status === "needs_refresh")) ||
    factory.status === "needs_refresh";
  if (!allowed) {
    return {
      ok: false,
      status: 403,
      message: "Only rejected or needs_refresh factories can be resubmitted.",
    };
  }

  Object.assign(factory, {
    registered_name: input.registered_name,
    entity_classification: input.entity_classification,
    primary_sector: input.primary_sector,
    industrial_cluster: input.industrial_cluster,
    physical_address: input.physical_address,
    workforce_size: input.workforce_size,
    website_or_fb: input.website_or_fb || null,
    gps_lat: input.gps_lat,
    gps_lng: input.gps_lng,
    gps_accuracy_m: Math.round(input.gps_accuracy_m),
    core_products: input.core_products,
    export_status: input.export_status,
    export_markets: input.export_markets,
    moq_lead_time: input.moq_lead_time,
    monthly_capacity: input.monthly_capacity,
    certifications: input.certifications,
    machinery_observed: input.machinery_observed || null,
    raw_materials: input.raw_materials || null,
    vendor_needs: input.vendor_needs,
    power_roof_profile: input.power_roof_profile || null,
    whatsapp_opt_in: input.whatsapp_opt_in,
    status: "pending_audit" as VerificationStatus,
    revision_count: (factory.revision_count ?? 0) + 1,
    last_resubmitted_at: now,
    last_verified_at: now,
    next_refresh_due_at: refreshDue,
    submitted_by: input.submitted_by.id,
    updated_at: now,
  });

  const comm = store.contacts.find(
    (c) => c.factory_id === factoryId && c.purpose === "commercial_export"
  );
  if (comm) {
    comm.full_name = input.commercial_contact.name;
    comm.designation = input.commercial_contact.designation;
    comm.phone_e164 = input.commercial_contact.phone;
    comm.email = input.commercial_contact.email || null;
  }
  const proc = store.contacts.find(
    (c) => c.factory_id === factoryId && c.purpose === "procurement_vendor"
  );
  if (proc) {
    proc.full_name = input.procurement_contact.name;
    proc.designation = input.procurement_contact.designation;
    proc.phone_e164 = input.procurement_contact.phone;
    proc.email = input.procurement_contact.email || null;
  }

  for (const ep of input.evidence_paths) {
    store.evidence.push({
      id: `ev-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      factory_id: factoryId,
      evidence_type: ep.evidence_type,
      storage_path: ep.storage_path,
      preview_url: buildEvidenceSvgDataUri({
        factoryCode: factory.factory_code,
        factoryName: factory.registered_name,
        evidenceType: ep.evidence_type,
        gpsLat: input.gps_lat,
        gpsLng: input.gps_lng,
        accuracyM: Math.round(input.gps_accuracy_m),
        agentCode: input.submitted_by.agent_code ?? "UIX-AGT-04",
        capturedAt: now,
        accentNote: `Revision #${factory.revision_count}`,
      }),
      ocr_raw_text: null,
      captured_at: now,
    });
  }

  return { ok: true, factory };
}

export async function findNearbyFactoriesForAgent(params: {
  lat?: number;
  lng?: number;
  radiusM?: number;
  cluster?: string;
  refreshOnly?: boolean;
  limit?: number;
}): Promise<NearbyFactoryItem[]> {
  const radiusM = Math.max(100, Math.min(25000, params.radiusM ?? 2000));
  const limit = Math.max(1, Math.min(100, params.limit ?? 40));
  const nowMs = Date.now();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    if (typeof params.lat === "number" && typeof params.lng === "number") {
      const { data, error } = await supabase.rpc("find_nearby_factories_for_agent", {
        p_lat: params.lat,
        p_lng: params.lng,
        p_radius_m: radiusM,
        p_limit: limit,
      });
      if (!error && Array.isArray(data)) {
        const items: NearbyFactoryItem[] = data.map((row: Record<string, unknown>) => {
          const due = String(row.next_refresh_due_at ?? new Date().toISOString());
          const st = row.status as VerificationStatus;
          return {
            id: String(row.id),
            factory_code: String(row.factory_code),
            registered_name: String(row.registered_name),
            primary_sector: String(row.primary_sector),
            industrial_cluster: String(row.industrial_cluster),
            physical_address: (row.physical_address as string | null) ?? null,
            status: st,
            gps_lat: (row.gps_lat as number | null) ?? null,
            gps_lng: (row.gps_lng as number | null) ?? null,
            last_verified_at: String(row.last_verified_at ?? new Date().toISOString()),
            next_refresh_due_at: due,
            distance_m: typeof row.distance_m === "number" ? row.distance_m : null,
            needs_refresh_flag: st === "needs_refresh" || new Date(due).getTime() <= nowMs,
          };
        });
        return params.refreshOnly ? items.filter((i) => i.needs_refresh_flag) : items;
      }
    }

    let q = supabase
      .from("factories")
      .select(
        "id, factory_code, registered_name, primary_sector, industrial_cluster, physical_address, status, gps_lat, gps_lng, last_verified_at, next_refresh_due_at"
      )
      .order("last_verified_at", { ascending: true })
      .limit(limit);
    if (params.cluster) q = q.eq("industrial_cluster", params.cluster);
    const { data } = await q;
    const items: NearbyFactoryItem[] = (data ?? []).map((row) => {
      const dist =
        typeof params.lat === "number" &&
        typeof params.lng === "number" &&
        typeof row.gps_lat === "number" &&
        typeof row.gps_lng === "number"
          ? haversineMeters(params.lat, params.lng, row.gps_lat, row.gps_lng)
          : null;
      const due = String(row.next_refresh_due_at ?? new Date().toISOString());
      const st = row.status as VerificationStatus;
      return {
        id: row.id,
        factory_code: row.factory_code,
        registered_name: row.registered_name,
        primary_sector: row.primary_sector,
        industrial_cluster: row.industrial_cluster,
        physical_address: row.physical_address ?? null,
        status: st,
        gps_lat: row.gps_lat ?? null,
        gps_lng: row.gps_lng ?? null,
        last_verified_at: row.last_verified_at,
        next_refresh_due_at: due,
        distance_m: dist,
        needs_refresh_flag: st === "needs_refresh" || new Date(due).getTime() <= nowMs,
      };
    });
    return params.refreshOnly ? items.filter((i) => i.needs_refresh_flag) : items;
  }

  if (!isDemoModeEnabled()) return [];
  const store = getDemoStore();
  let items: NearbyFactoryItem[] = store.factories.map((f) => {
    const dist =
      typeof params.lat === "number" &&
      typeof params.lng === "number" &&
      typeof f.gps_lat === "number" &&
      typeof f.gps_lng === "number"
        ? haversineMeters(params.lat, params.lng, f.gps_lat, f.gps_lng)
        : null;
    const due = f.next_refresh_due_at;
    return {
      id: f.id,
      factory_code: f.factory_code,
      registered_name: f.registered_name,
      primary_sector: f.primary_sector,
      industrial_cluster: f.industrial_cluster,
      physical_address: f.physical_address,
      status: f.status,
      gps_lat: f.gps_lat,
      gps_lng: f.gps_lng,
      last_verified_at: f.last_verified_at,
      next_refresh_due_at: due,
      distance_m: dist,
      needs_refresh_flag: f.status === "needs_refresh" || new Date(due).getTime() <= nowMs,
    };
  });

  if (params.cluster) {
    items = items.filter((i) => i.industrial_cluster === params.cluster);
  }
  if (typeof params.lat === "number" && typeof params.lng === "number" && !params.cluster) {
    items = items.filter((i) => i.distance_m !== null && i.distance_m <= radiusM);
  }
  if (params.refreshOnly) {
    items = items.filter((i) => i.needs_refresh_flag);
  }
  items.sort((a, b) => (a.distance_m ?? 9999999) - (b.distance_m ?? 9999999));
  return items.slice(0, limit);
}

export async function listAgentInspections(agentId: string): Promise<InspectionRequest[]> {
  const all = await listInspections();
  return all.filter((ins) => ins.assigned_agent_id === agentId);
}

export async function updateAgentInspection(params: {
  inspectionId: string;
  agent: Profile;
  action: "check_in" | "complete";
  lat?: number;
  lng?: number;
  accuracyM?: number;
  reportSummary?: string;
  reportChecklist?: InspectionChecklistItem[];
  reportPhotos?: InspectionReportPhoto[];
  reportUrl?: string | null;
}): Promise<
  | { ok: true; inspection: InspectionRequest; bonusCreditedBdt?: number }
  | { ok: false; status: number; message: string }
> {
  const settings = await getPlatformSettings();
  const now = new Date().toISOString();
  const isAdmin = params.agent.role === "admin";

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: existing } = await supabase
      .from("inspection_requests")
      .select("*, factories(factory_code, registered_name, industrial_cluster, physical_address, gps_lat, gps_lng)")
      .eq("id", params.inspectionId)
      .maybeSingle();

    if (!existing) return { ok: false, status: 404, message: "Inspection not found." };
    if (!isAdmin && existing.assigned_agent_id !== params.agent.id) {
      return { ok: false, status: 403, message: "This inspection is not assigned to you." };
    }

    const factoryInfo = existing.factories as {
      factory_code?: string;
      registered_name?: string;
      industrial_cluster?: string;
      physical_address?: string | null;
      gps_lat?: number | null;
      gps_lng?: number | null;
    } | null;

    if (params.action === "check_in") {
      const dist =
        typeof params.lat === "number" &&
        typeof params.lng === "number" &&
        typeof factoryInfo?.gps_lat === "number" &&
        typeof factoryInfo?.gps_lng === "number"
          ? haversineMeters(params.lat, params.lng, factoryInfo.gps_lat, factoryInfo.gps_lng)
          : null;

      const { error } = await supabase
        .from("inspection_requests")
        .update({
          status: "in_progress",
          checkin_lat: params.lat ?? null,
          checkin_lng: params.lng ?? null,
          checkin_accuracy_m: params.accuracyM ? Math.round(params.accuracyM) : null,
          checkin_distance_m: dist,
          checked_in_at: now,
          updated_at: now,
        })
        .eq("id", params.inspectionId);

      if (error) return { ok: false, status: 500, message: error.message };
      const all = await listInspections();
      const updated = all.find((i) => i.id === params.inspectionId);
      return { ok: true, inspection: updated! };
    }

    // Complete inspection & idempotently credit BDT bonus
    if (!params.reportSummary || params.reportSummary.trim().length < 10) {
      return {
        ok: false,
        status: 400,
        message: "Provide an inspector summary (at least 10 characters) before completing.",
      };
    }

    const { error } = await supabase
      .from("inspection_requests")
      .update({
        status: "completed",
        report_summary: params.reportSummary.trim(),
        report_checklist: params.reportChecklist ?? [],
        report_photos: params.reportPhotos ?? [],
        report_url: params.reportUrl ? params.reportUrl.trim() : existing.report_url,
        completed_at: now,
        updated_at: now,
      })
      .eq("id", params.inspectionId);

    if (error) return { ok: false, status: 500, message: error.message };

    let bonusCreditedBdt = 0;
    const targetAgentId = (existing.assigned_agent_id as string | null) ?? params.agent.id;
    const { data: existingBonus } = await supabase
      .from("agent_payouts")
      .select("id")
      .eq("inspection_id", params.inspectionId)
      .eq("payout_type", "live_inspection")
      .maybeSingle();

    if (!existingBonus && settings.inspection_payout_bdt > 0) {
      const { error: payErr } = await supabase.from("agent_payouts").insert({
        agent_id: targetAgentId,
        factory_id: existing.factory_id,
        inspection_id: params.inspectionId,
        payout_type: "live_inspection",
        amount_bdt: settings.inspection_payout_bdt,
        status: "pending",
        phone_audit_required: false,
        phone_audit_status: "not_required",
        phone_audit_notes: `Live inspection bonus for ${factoryInfo?.factory_code ?? existing.factory_id}`,
      });
      if (!payErr) bonusCreditedBdt = settings.inspection_payout_bdt;
    }

    const all = await listInspections();
    const updated = all.find((i) => i.id === params.inspectionId);
    return { ok: true, inspection: updated!, bonusCreditedBdt };
  }

  if (!isDemoModeEnabled()) {
    return { ok: false, status: 503, message: "Database is not configured." };
  }

  const store = getDemoStore();
  const ins = store.inspections.find((i) => i.id === params.inspectionId);
  if (!ins) return { ok: false, status: 404, message: "Inspection not found." };
  if (!isAdmin && ins.assigned_agent_id !== params.agent.id) {
    return { ok: false, status: 403, message: "This inspection is not assigned to you." };
  }

  const factory = store.factories.find((f) => f.id === ins.factory_id);

  if (params.action === "check_in") {
    const dist =
      typeof params.lat === "number" &&
      typeof params.lng === "number" &&
      typeof factory?.gps_lat === "number" &&
      typeof factory?.gps_lng === "number"
        ? haversineMeters(params.lat, params.lng, factory.gps_lat, factory.gps_lng)
        : null;
    ins.status = "in_progress";
    ins.checkin_lat = params.lat ?? null;
    ins.checkin_lng = params.lng ?? null;
    ins.checkin_accuracy_m = params.accuracyM ? Math.round(params.accuracyM) : null;
    ins.checkin_distance_m = dist;
    ins.checked_in_at = now;
    ins.updated_at = now;
    return {
      ok: true,
      inspection: {
        ...ins,
        factory_code: factory?.factory_code ?? ins.factory_code,
        factory_name: factory?.registered_name ?? ins.factory_name,
        factory_address: factory?.physical_address ?? ins.factory_address ?? null,
        factory_gps_lat: factory?.gps_lat ?? ins.factory_gps_lat ?? null,
        factory_gps_lng: factory?.gps_lng ?? ins.factory_gps_lng ?? null,
      },
    };
  }

  if (!params.reportSummary || params.reportSummary.trim().length < 10) {
    return {
      ok: false,
      status: 400,
      message: "Provide an inspector summary (at least 10 characters) before completing.",
    };
  }

  ins.status = "completed";
  ins.report_summary = params.reportSummary.trim();
  ins.report_checklist = params.reportChecklist ?? [];
  ins.report_photos = params.reportPhotos ?? [];
  if (params.reportUrl) ins.report_url = params.reportUrl.trim();
  ins.completed_at = now;
  ins.updated_at = now;

  let bonusCreditedBdt = 0;
  const targetAgentId = ins.assigned_agent_id ?? params.agent.id;
  const existsBonus = store.payouts.some(
    (p) => p.inspection_id === ins.id && p.payout_type === "live_inspection"
  );
  if (!existsBonus && settings.inspection_payout_bdt > 0) {
    const targetAgent = store.profiles.find((p) => p.id === targetAgentId);
    store.payouts.unshift({
      id: `pay-insp-${ins.id}`,
      agent_id: targetAgentId,
      agent_name: targetAgent?.full_name ?? params.agent.full_name,
      agent_code: targetAgent?.agent_code ?? params.agent.agent_code ?? undefined,
      factory_id: ins.factory_id,
      factory_code: factory?.factory_code ?? ins.factory_code,
      factory_name: factory?.registered_name ?? ins.factory_name,
      payout_type: "live_inspection",
      inspection_id: ins.id,
      amount_bdt: settings.inspection_payout_bdt,
      status: "pending",
      phone_audit_required: false,
      phone_audit_status: "not_required",
      phone_audit_notes: `Live inspection bonus for ${factory?.factory_code ?? ins.factory_id}`,
      paid_at: null,
      created_at: now,
    });
    bonusCreditedBdt = settings.inspection_payout_bdt;
  }

  return {
    ok: true,
    inspection: {
      ...ins,
      factory_code: factory?.factory_code ?? ins.factory_code,
      factory_name: factory?.registered_name ?? ins.factory_name,
      factory_address: factory?.physical_address ?? ins.factory_address ?? null,
      factory_gps_lat: factory?.gps_lat ?? ins.factory_gps_lat ?? null,
      factory_gps_lng: factory?.gps_lng ?? ins.factory_gps_lng ?? null,
    },
    bonusCreditedBdt,
  };
}

export async function getAgentDashboardData(agentId: string): Promise<AgentDashboardData> {
  const [profile, settings, submissionsRes, payouts, inspections] = await Promise.all([
    getAgentProfile(agentId),
    getPlatformSettings(),
    listAgentSubmissions(agentId),
    listPayouts(agentId),
    listAgentInspections(agentId),
  ]);

  const factories = submissionsRes.factories;
  const todayKey = dhakaDateKey(new Date().toISOString());
  const monthKey = todayKey.slice(0, 7);

  const todaySubmissions = factories.filter((f) => dhakaDateKey(f.created_at) === todayKey).length;
  const monthSubmissions = factories.filter((f) =>
    dhakaDateKey(f.created_at).startsWith(monthKey)
  ).length;

  const statusCounts = {
    total: factories.length,
    pending_audit: factories.filter((f) => f.status === "pending_audit").length,
    approved: factories.filter((f) => f.status === "approved").length,
    rejected: factories.filter((f) => f.status === "rejected").length,
    flagged_broker: factories.filter((f) => f.status === "flagged_broker").length,
    needs_refresh: factories.filter((f) => f.status === "needs_refresh").length,
  };

  const decided = statusCounts.approved + statusCounts.rejected + statusCounts.flagged_broker;
  const approvalRatePct = decided > 0 ? Math.round((statusCounts.approved / decided) * 100) : 100;

  const pendingBdt = payouts
    .filter((p) => p.status === "pending" || p.status === "batched")
    .reduce((s, p) => s + p.amount_bdt, 0);
  const heldBdt = payouts
    .filter((p) => p.status === "held")
    .reduce((s, p) => s + p.amount_bdt, 0);
  const paidBdt = payouts
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount_bdt, 0);

  const fallbackProfile: Profile = profile ?? {
    id: agentId,
    role: "agent",
    full_name: "Field Agent",
    is_active: true,
    daily_visit_target: 5,
    created_at: new Date().toISOString(),
  };

  return {
    profile: fallbackProfile,
    todaySubmissions,
    monthSubmissions,
    dailyTarget: fallbackProfile.daily_visit_target ?? 5,
    streakDays: computeStreakDays(factories.map((f) => f.created_at)),
    approvalRatePct,
    statusCounts,
    earnings: {
      pendingBdt,
      heldBdt,
      paidBdt,
      approvedVisits: statusCounts.approved,
      completedInspections: inspections.filter((i) => i.status === "completed").length,
    },
    actionNeeded: {
      inspections: inspections.filter(
        (i) => i.status === "assigned" || i.status === "in_progress"
      ),
      revisions: factories
        .filter((f) => f.status === "rejected" || f.status === "needs_refresh")
        .map((f) => ({
          id: f.id,
          factory_code: f.factory_code,
          registered_name: f.registered_name,
          industrial_cluster: f.industrial_cluster,
          status: f.status,
          audit_notes: f.audit_notes,
          updated_at: f.updated_at,
        })),
      heldPayouts: payouts.filter((p) => p.status === "held"),
    },
    recentSubmissions: factories.slice(0, 6).map((f) => ({
      id: f.id,
      factory_code: f.factory_code,
      registered_name: f.registered_name,
      primary_sector: f.primary_sector,
      industrial_cluster: f.industrial_cluster,
      status: f.status,
      broker_risk_score: f.broker_risk_score,
      created_at: f.created_at,
      updated_at: f.updated_at,
    })),
    rates: {
      agent_payout_bdt: settings.agent_payout_bdt,
      inspection_payout_bdt: settings.inspection_payout_bdt,
      max_gps_accuracy_m: settings.max_gps_accuracy_m,
      duplicate_radius_m: settings.duplicate_radius_m,
    },
  };
}
