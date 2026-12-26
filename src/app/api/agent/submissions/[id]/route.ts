import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import {
  enrichFactoryById,
  getAgentFactoryForRevision,
  resubmitAgentFactory,
} from "@/lib/data/repository";

const ContactSchema = z.object({
  name: z.string().min(2),
  designation: z.string().min(1).default("Manager"),
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal("")),
});

const ResubmitSchema = z.object({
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
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const { id } = await context.params;
  const factory = await getAgentFactoryForRevision(
    id,
    session.user.id,
    session.user.role === "admin"
  );
  if (!factory) {
    return NextResponse.json(
      { ok: false, message: "Factory not found or not eligible for revision." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, factory });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = ResubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Validation failed.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = await resubmitAgentFactory(
    id,
    {
      ...parsed.data,
      submitted_by: session.user,
    },
    session.user.role === "admin"
  );

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  after(async () => {
    try {
      await enrichFactoryById(result.factory.id);
    } catch (err) {
      console.error("[agent/submissions] background AI enrichment failed:", err);
    }
  });

  return NextResponse.json({
    ok: true,
    factory: {
      id: result.factory.id,
      factory_code: result.factory.factory_code,
      registered_name: result.factory.registered_name,
      status: result.factory.status,
      revision_count: result.factory.revision_count ?? 1,
    },
  });
}
