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
import type {
  AgentPayout,
  ContactPurpose,
  ContactUnlockRecord,
  CreditTransaction,
  CreditWallet,
  Factory,
  FactoryWithContacts,
  GroupedTaxonomies,
  InspectionRequest,
  Profile,
  RfqMatchResult,
  RfqRequirements,
  TaxonomyCategory,
  TaxonomyOption,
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
  const now = new Date().toISOString();
  const refreshDue = new Date(Date.now() + 60 * 86400 * 1000).toISOString();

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
        next_refresh_due_at: new Date(Date.now() + 60 * 86400 * 1000).toISOString(),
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
        .maybeSingle();

      if (!existingPayout) {
        const phoneAuditRequired = Math.random() < 0.1;
        await supabase.from("agent_payouts").insert({
          agent_id: updated.submitted_by,
          factory_id: updated.id,
          amount_bdt: AGENT_PAYOUT_PER_VISIT_BDT,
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
    factory.next_refresh_due_at = new Date(Date.now() + 60 * 86400 * 1000).toISOString();

    const existsPayout = store.payouts.some((p) => p.factory_id === factory.id);
    if (!existsPayout) {
      const approvedCount = store.payouts.length + 1;
      const phoneAuditRequired = approvedCount % 10 === 0; // Deterministic 10% phone audit
      const agent = store.profiles.find((p) => p.id === factory.submitted_by);
      store.payouts.unshift({
        id: `pay-${factory.factory_code.toLowerCase()}`,
        agent_id: factory.submitted_by,
        agent_name: agent?.full_name ?? "Tanvir Hossain",
        agent_code: agent?.agent_code ?? "UIX-AGT-04",
        factory_id: factory.id,
        factory_code: factory.factory_code,
        factory_name: factory.registered_name,
        amount_bdt: AGENT_PAYOUT_PER_VISIT_BDT,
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
      .select("*, factories(factory_code, registered_name, industrial_cluster)")
      .order("created_at", { ascending: false });
    if (buyerId) q = q.eq("buyer_id", buyerId);
    const { data } = await q;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const f = row.factories as {
        factory_code?: string;
        registered_name?: string;
        industrial_cluster?: string;
      } | null;
      return {
        ...(row as unknown as InspectionRequest),
        factory_code: f?.factory_code,
        factory_name: f?.registered_name,
        industrial_cluster: f?.industrial_cluster,
      };
    });
  }
  if (!isDemoModeEnabled()) return [];
  const store = getDemoStore();
  return buyerId ? store.inspections.filter((i) => i.buyer_id === buyerId) : store.inspections;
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
  action: "approve" | "reject";
  reviewNotes?: string;
  is_broker_risk?: boolean;
  label?: string;
  adminId: string;
}): Promise<TaxonomyOption | null> {
  const nextStatus = params.action === "approve" ? "approved" : "rejected";
  const now = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const patch: Record<string, unknown> = {
      status: nextStatus,
      reviewed_by: params.adminId,
      review_notes: params.reviewNotes?.trim() || null,
      updated_at: now,
    };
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
  item.status = nextStatus;
  item.reviewed_by = params.adminId;
  item.review_notes = params.reviewNotes?.trim() || null;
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
