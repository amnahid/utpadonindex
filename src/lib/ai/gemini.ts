import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  OCR_ENRICHMENT_SYSTEM_PROMPT,
  RFQ_EXTRACTION_SYSTEM_PROMPT,
  WHATSAPP_REFRESH_PARSER_PROMPT,
} from "./prompts";
import type {
  AiExtractedJson,
  Factory,
  OcrCardSuggestion,
  RfqRequirements,
} from "@/types/domain";
import { CERTIFICATIONS, SECTORS } from "@/types/domain";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.length < 10) return null;
  return new GoogleGenAI({ apiKey });
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(raw);
}

const EnrichmentSchema = z.object({
  ocr_factory_name: z.string().default(""),
  ocr_address: z.string().default(""),
  ocr_contact_name: z.string().optional(),
  ocr_phone: z.string().optional(),
  ocr_certifications: z.array(z.string()).default([]),
  broker_risk_score: z.number().min(0).max(1),
  broker_risk_reasons: z.array(z.string()).default([]),
  summary: z.string().default(""),
});

export async function runFactoryEnrichment(
  factory: Factory,
  evidenceOcrTexts: string[] = []
): Promise<{ broker_risk_score: number; ai_extracted_json: AiExtractedJson }> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = [
        `Factory Code: ${factory.factory_code}`,
        `Agent-entered Name: ${factory.registered_name}`,
        `Classification: ${factory.entity_classification}`,
        `Sector: ${factory.primary_sector}`,
        `Cluster: ${factory.industrial_cluster}`,
        `Address: ${factory.physical_address ?? "N/A"}`,
        `GPS: ${factory.gps_lat}, ${factory.gps_lng} (±${factory.gps_accuracy_m}m)`,
        `Machinery Observed: ${factory.machinery_observed ?? "None entered"}`,
        `Certifications Claimed: ${factory.certifications.join(", ") || "None"}`,
        `Core Products: ${factory.core_products}`,
        evidenceOcrTexts.length > 0
          ? `Evidence OCR Text:\n${evidenceOcrTexts.join("\n---\n")}`
          : "No raw OCR snippets provided; evaluate broker risk from metadata.",
      ].join("\n");

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `${OCR_ENRICHMENT_SYSTEM_PROMPT}\n\n${prompt}`,
        config: { responseMimeType: "application/json" },
      });

      const parsed = EnrichmentSchema.parse(extractJsonObject(response.text ?? "{}"));
      const comparisons = buildFieldComparisons(factory, parsed);

      return {
        broker_risk_score: Math.round(parsed.broker_risk_score * 100) / 100,
        ai_extracted_json: {
          ocr_factory_name: parsed.ocr_factory_name || factory.registered_name,
          ocr_address: parsed.ocr_address || factory.physical_address || "",
          ocr_contact_name: parsed.ocr_contact_name,
          ocr_phone: parsed.ocr_phone,
          ocr_certifications: parsed.ocr_certifications,
          broker_risk_reasons: parsed.broker_risk_reasons,
          field_comparisons: comparisons,
          model: "gemini-2.5-flash",
          enriched_at: new Date().toISOString(),
          summary: parsed.summary,
        },
      };
    } catch (err) {
      console.warn("[gemini] Enrichment fallback:", err);
    }
  }

  // Deterministic high-signal broker risk + OCR audit heuristic for Demo Mode
  const reasons: string[] = [];
  let risk = 0.08;
  const nameLower = factory.registered_name.toLowerCase();
  const classLower = factory.entity_classification.toLowerCase();
  const addrLower = (factory.physical_address ?? "").toLowerCase();

  if (/(trading|buying house|overseas|sourcing|associates|traders|international)/.test(nameLower)) {
    risk += 0.48;
    reasons.push("Registered name contains trading/buying-house keywords.");
  }
  if (classLower.includes("trading") || classLower.includes("broker")) {
    risk += 0.35;
    reasons.push("Agent classified entity as trading/buying house.");
  }
  if (/(gulshan|banani|uttara|baridhara|apartment|floor|suite)/.test(addrLower)) {
    risk += 0.25;
    reasons.push("Address resembles a commercial office/residential suite rather than an industrial shed.");
  }
  if (!factory.machinery_observed || factory.machinery_observed.trim().length < 8) {
    risk += 0.18;
    reasons.push("No physical machinery lines were logged during floor visit.");
  }
  if ((factory.gps_accuracy_m ?? 999) > 100) {
    risk += 0.08;
    reasons.push(`GPS accuracy is degraded (±${factory.gps_accuracy_m}m).`);
  }
  if (reasons.length === 0) {
    reasons.push("Direct physical machinery, industrial cluster GPS, and factory signage align cleanly.");
  }

  const clampedRisk = Math.min(0.98, Math.round(risk * 100) / 100);
  const ocrName = factory.registered_name;
  const ocrAddress = factory.physical_address ?? `${factory.industrial_cluster}, Bangladesh`;
  const mockParsed = {
    ocr_factory_name: ocrName,
    ocr_address: ocrAddress,
    ocr_certifications: factory.certifications,
    broker_risk_score: clampedRisk,
    broker_risk_reasons: reasons,
    summary:
      clampedRisk >= 0.5
        ? "Elevated broker/intermediary risk detected. Recommend phone audit & utility bill check before publishing."
        : "Strong direct-manufacturer signal. Gate signage, cluster GPS, and machinery inventory are consistent.",
  };

  return {
    broker_risk_score: clampedRisk,
    ai_extracted_json: {
      ...mockParsed,
      field_comparisons: buildFieldComparisons(factory, mockParsed),
      model: "gemini-2.5-flash (simulated)",
      enriched_at: new Date().toISOString(),
    },
  };
}

function buildFieldComparisons(
  factory: Factory,
  parsed: z.infer<typeof EnrichmentSchema>
) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const nameMatch =
    !parsed.ocr_factory_name ||
    norm(parsed.ocr_factory_name) === norm(factory.registered_name) ||
    norm(parsed.ocr_factory_name).includes(norm(factory.registered_name).slice(0, 8));
  const addrMatch =
    !parsed.ocr_address ||
    !factory.physical_address ||
    norm(parsed.ocr_address).slice(0, 12) === norm(factory.physical_address).slice(0, 12);

  const agentCerts = factory.certifications.join(", ") || "None";
  const ocrCerts = parsed.ocr_certifications.join(", ") || "None";
  const certMatch =
    parsed.ocr_certifications.length === 0 ||
    factory.certifications.every((c) =>
      parsed.ocr_certifications.some((oc) => norm(oc).includes(norm(c).slice(0, 5)))
    );

  return [
    {
      field: "registered_name",
      label: "Registered Factory Name",
      agentValue: factory.registered_name,
      ocrValue: parsed.ocr_factory_name || factory.registered_name,
      match: nameMatch,
      confidence: nameMatch ? 0.96 : 0.72,
    },
    {
      field: "physical_address",
      label: "Physical Address",
      agentValue: factory.physical_address ?? "N/A",
      ocrValue: parsed.ocr_address || factory.physical_address || "N/A",
      match: addrMatch,
      confidence: addrMatch ? 0.91 : 0.64,
    },
    {
      field: "certifications",
      label: "Compliance Certifications",
      agentValue: agentCerts,
      ocrValue: ocrCerts,
      match: certMatch,
      confidence: certMatch ? 0.93 : 0.58,
    },
  ];
}

const RfqSchema = z.object({
  sector: z.string().nullable().default(null),
  product_summary: z.string().default(""),
  target_quantity: z.string().nullable().default(null),
  target_moq: z.string().nullable().default(null),
  required_certifications: z.array(z.string()).default([]),
  target_markets: z.array(z.string()).default([]),
  material_specs: z.array(z.string()).default([]),
  lead_time_preference: z.string().nullable().default(null),
});

export async function parseRfqRequirements(
  rfqText: string,
  attachment?: { base64: string; mimeType: string }
): Promise<RfqRequirements> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
        {
          text: `${RFQ_EXTRACTION_SYSTEM_PROMPT}\n\nRFQ Text:\n${rfqText || "See attached tech-pack document."}`,
        },
      ];
      if (attachment) {
        parts.push({
          inlineData: { data: attachment.base64, mimeType: attachment.mimeType },
        });
      }
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: parts,
        config: { responseMimeType: "application/json" },
      });
      const parsed = RfqSchema.parse(extractJsonObject(response.text ?? "{}"));
      return parsed;
    } catch (err) {
      console.warn("[gemini] RFQ parse fallback:", err);
    }
  }

  // Deterministic RFQ keyword parser for Demo Mode
  const lower = rfqText.toLowerCase();
  let sector: string | null = null;
  if (/(hoodie|t-shirt|knit|fleece|polo|jersey|sweatshirt|organic cotton)/.test(lower)) {
    sector = "Knitwear & RMG";
  } else if (/(denim|jeans|trouser|chino|woven|twill)/.test(lower)) {
    sector = "Woven Denim & Trousers";
  } else if (/(leather|boot|shoe|footwear|bag|belt|wallet|lwg)/.test(lower)) {
    sector = "Leather & Footwear";
  } else if (/(box|carton|poly|plastic|packaging|corrugat|bottle|hdpe|ldpe)/.test(lower)) {
    sector = "Plastics & Packaging";
  } else if (/(jute|burlap|tote|eco-bag|canvas)/.test(lower)) {
    sector = "Jute & Eco-Bags";
  } else if (/(towel|bedding|terry|home textile|sheet)/.test(lower)) {
    sector = "Home Textiles";
  } else {
    const matched = SECTORS.find((s) => lower.includes(s.toLowerCase().split(" ")[0]));
    sector = matched ?? null;
  }

  const requiredCerts = CERTIFICATIONS.filter((cert) => {
    const key = cert.toLowerCase().split(" ")[0];
    return lower.includes(key) || (key === "oeko-tex" && lower.includes("oeko"));
  });

  const targetMarkets: string[] = [];
  if (/\b(eu|europe|germany|netherlands|france|nordic)\b/.test(lower)) {
    targetMarkets.push("EU (Germany / Netherlands / France)");
  }
  if (/\b(usa|us|united states|american)\b/.test(lower)) targetMarkets.push("USA");
  if (/\b(uk|britain|london)\b/.test(lower)) targetMarkets.push("UK");
  if (/\b(japan|tokyo)\b/.test(lower)) targetMarkets.push("Japan");

  const qtyMatch = rfqText.match(/(\d[\d,]*\s*(?:pcs|pieces|units|kg|tons|pairs|sets))/i);
  const leadMatch = rfqText.match(/(\d{2,3}\s*(?:days|weeks))/i);

  const materials: string[] = [];
  for (const kw of [
    "organic cotton",
    "recycled polyester",
    "fleece",
    "gsm",
    "selvedge",
    "denim",
    "full-grain leather",
    "cowhide",
    "hdpe",
    "kraft",
    "corrugated",
    "jute",
    "bamboo",
  ]) {
    if (lower.includes(kw)) materials.push(kw);
  }

  return {
    sector,
    product_summary:
      rfqText.trim().slice(0, 180) || "Attached tech-pack sourcing inquiry",
    target_quantity: qtyMatch ? qtyMatch[1] : null,
    target_moq: qtyMatch ? qtyMatch[1] : null,
    required_certifications: [...requiredCerts],
    target_markets: targetMarkets,
    material_specs: materials,
    lead_time_preference: leadMatch ? leadMatch[1] : null,
  };
}

const WhatsAppUpdateSchema = z.object({
  operational_status: z
    .enum(["active", "busy_full_capacity", "accepting_orders", "temporarily_closed"])
    .default("active"),
  moq_or_capacity_note: z.string().nullable().default(null),
  vendor_needs_added: z.array(z.string()).default([]),
  new_certifications: z.array(z.string()).default([]),
  summary_english: z.string().default(""),
  confidence: z.number().min(0).max(1).default(0.85),
});

export async function parseWhatsAppRefreshReply(
  textContent: string,
  audio?: { base64: string; mimeType: string }
): Promise<z.infer<typeof WhatsAppUpdateSchema>> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
        {
          text: `${WHATSAPP_REFRESH_PARSER_PROMPT}\n\nInbound message text: ${textContent || "(voice note attached)"}`,
        },
      ];
      if (audio) {
        parts.push({ inlineData: { data: audio.base64, mimeType: audio.mimeType } });
      }
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: parts,
        config: { responseMimeType: "application/json" },
      });
      return WhatsAppUpdateSchema.parse(extractJsonObject(response.text ?? "{}"));
    } catch (err) {
      console.warn("[gemini] WhatsApp parse fallback:", err);
    }
  }

  const lower = textContent.toLowerCase();
  const vendorNeeds: string[] = [];
  if (/(solar|biddyut|bidyut|rooftop|electricity)/.test(lower)) {
    vendorNeeds.push("Rooftop Solar EPC");
  }
  if (/(dye|chemical|rong|color)/.test(lower)) {
    vendorNeeds.push("Dyes & Specialty Chemicals");
  }
  if (/(erp|software|hisab)/.test(lower)) {
    vendorNeeds.push("ERP / Production Software");
  }
  if (/(etp|water|pani)/.test(lower)) {
    vendorNeeds.push("ETP / Water Treatment Plant");
  }

  const newCerts: string[] = [];
  if (/bsci/.test(lower)) newCerts.push("BSCI / amfori");
  if (/oeko/.test(lower)) newCerts.push("OEKO-TEX Standard 100");
  if (/gots/.test(lower)) newCerts.push("GOTS Organic");
  if (/lwg/.test(lower)) newCerts.push("LWG Gold Rated");

  const status = /(bandha|bondho|closed)/.test(lower)
    ? "temporarily_closed"
    : /(full|busy|packed)/.test(lower)
    ? "busy_full_capacity"
    : /(order|free|capacity|slot|open|running|choltese)/.test(lower)
    ? "accepting_orders"
    : "active";

  return {
    operational_status: status,
    moq_or_capacity_note: textContent.slice(0, 140) || "Voice note confirmed factory active.",
    vendor_needs_added: vendorNeeds,
    new_certifications: newCerts,
    summary_english: `Factory confirmed status "${status.replace(/_/g, " ")}"${vendorNeeds.length ? ` and requested ${vendorNeeds.join(", ")}` : ""}.`,
    confidence: 0.88,
  };
}

const OcrCardSchema = z.object({
  factory_name: z.string().optional(),
  physical_address: z.string().optional(),
  contact_name: z.string().optional(),
  designation: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  website: z.string().optional(),
  confidence: z.number().min(0).max(1).default(0.85),
  raw_note: z.string().optional(),
});

export async function extractCardOrSignboardOcr(params: {
  imageBase64: string;
  mimeType: string;
  photoType: "visiting_card" | "gate_photo";
  factoryNameHint?: string;
}): Promise<OcrCardSuggestion> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const cleanBase64 = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const instruction =
        params.photoType === "gate_photo"
          ? "Extract the factory registered name, physical gate address, website/phone if visible from this factory gate signboard photo in Bangladesh. Return JSON only with keys: factory_name, physical_address, phone, website, confidence (0-1), raw_note."
          : "Extract structured contact and factory information from this business visiting card photo in Bangladesh. Normalize phone numbers to +880 format when possible. Return JSON only with keys: factory_name, physical_address, contact_name, designation, phone, email, website, confidence (0-1), raw_note.";

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          instruction,
          {
            inlineData: {
              mimeType: params.mimeType || "image/jpeg",
              data: cleanBase64,
            },
          },
        ],
        config: { responseMimeType: "application/json" },
      });

      const parsed = OcrCardSchema.parse(extractJsonObject(response.text ?? "{}"));
      return {
        photo_type: params.photoType,
        ...parsed,
        model: "gemini-2.5-flash",
      };
    } catch (err) {
      console.warn("[gemini] OCR card extraction fallback:", err);
    }
  }

  // Deterministic high-signal fallback for Demo Mode / missing GEMINI_API_KEY
  const cleanName = params.factoryNameHint?.trim() || "Dhaka Knit Composite Ltd.";
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 18);

  if (params.photoType === "gate_photo") {
    return {
      photo_type: "gate_photo",
      factory_name: cleanName,
      physical_address: "Plot 27, Konabari BSCIC Industrial Estate, Gazipur 1700",
      website: `https://${slug || "factory"}.com.bd`,
      confidence: 0.91,
      model: "demo-ocr-fallback",
      raw_note: "Simulated signboard OCR (set GEMINI_API_KEY for live Vision extraction).",
    };
  }

  return {
    photo_type: "visiting_card",
    factory_name: cleanName,
    physical_address: "Plot 27, Konabari BSCIC Industrial Estate, Gazipur 1700",
    contact_name: "Mahmud Hasan",
    designation: "AGM Merchandising & Exports",
    phone: "+8801715889944",
    email: `exports@${slug || "factory"}.com.bd`,
    website: `https://${slug || "factory"}.com.bd`,
    confidence: 0.93,
    model: "demo-ocr-fallback",
    raw_note: "Simulated visiting card OCR (set GEMINI_API_KEY for live Vision extraction).",
  };
}
