import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import {
  checkNearbyDuplicate,
  createSubmittedFactory,
  enrichFactoryById,
  getPlatformSettings,
} from "@/lib/data/repository";

const ContactSchema = z.object({
  name: z.string().min(2),
  designation: z.string().min(1).default("Manager"),
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal("")),
});

const SubmitSchema = z.object({
  registered_name: z.string().min(2).max(160),
  entity_classification: z.string().min(2),
  primary_sector: z.string().min(2),
  industrial_cluster: z.string().min(2),
  physical_address: z.string().min(4),
  workforce_size: z.string().default("100 - 250"),
  website_or_fb: z.string().optional().or(z.literal("")),
  gps_lat: z.number().min(-90).max(90),
  gps_lng: z.number().min(-180).max(180),
  gps_accuracy_m: z.number().positive(),
  core_products: z.string().min(4),
  export_status: z.string().default("Direct Exporter"),
  export_markets: z.array(z.string()).default([]),
  moq_lead_time: z.string().default("TBD"),
  monthly_capacity: z.string().default("TBD"),
  certifications: z.array(z.string()).default([]),
  machinery_observed: z.string().default(""),
  raw_materials: z.string().default(""),
  vendor_needs: z.array(z.string()).default([]),
  power_roof_profile: z.string().default(""),
  whatsapp_opt_in: z.enum(["Yes", "No"]).default("No"),
  commercial_contact: ContactSchema,
  procurement_contact: ContactSchema,
  evidence_paths: z
    .array(
      z.object({
        evidence_type: z.enum(["gate_photo", "floor_photo", "visiting_card", "certificate"]),
        storage_path: z.string().min(3),
      })
    )
    .default([]),
  allowDuplicateOverride: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = SubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Validation failed.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const settings = await getPlatformSettings();

  // Anti-fraud guardrail 1: Reject weak GPS accuracy exceeding configured max
  if (data.gps_accuracy_m > settings.max_gps_accuracy_m) {
    return NextResponse.json(
      {
        ok: false,
        error: "GPS_ACCURACY_TOO_LOW",
        message: `GPS accuracy (±${Math.round(data.gps_accuracy_m)}m) exceeds the ${settings.max_gps_accuracy_m}m verification limit. Move outdoors and re-lock GPS.`,
      },
      { status: 422 }
    );
  }

  // Anti-fraud guardrail 2: PostGIS / Haversine duplicate check
  if (!data.allowDuplicateOverride) {
    const nearby = await checkNearbyDuplicate(data.gps_lat, data.gps_lng, settings.duplicate_radius_m);
    if (nearby.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "DUPLICATE_FACTORY_NEARBY",
          message: `Existing factory ${nearby[0].factory_code} (${nearby[0].registered_name}) found ${nearby[0].distance_m}m away.`,
          duplicates: nearby,
        },
        { status: 409 }
      );
    }
  }

  const created = await createSubmittedFactory({
    ...data,
    submitted_by: session.user,
  });

  // Non-blocking AI OCR enrichment + broker risk + embedding via Next.js 15 after()
  after(async () => {
    try {
      await enrichFactoryById(created.id);
    } catch (err) {
      console.error("[agent/submit] background AI enrichment failed:", err);
    }
  });

  return NextResponse.json({
    ok: true,
    factory: {
      id: created.id,
      factory_code: created.factory_code,
      registered_name: created.registered_name,
      status: created.status,
    },
  });
}
