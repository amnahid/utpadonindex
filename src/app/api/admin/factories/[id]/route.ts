import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession, requirePermission } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/rbac";
import {
  deleteFactoryAdmin,
  enrichFactoryById,
  recordAdminAuditLog,
  updateFactoryAdmin,
} from "@/lib/data/repository";

const ContactPatchSchema = z.object({
  id: z.string().min(2),
  full_name: z.string().trim().min(1).max(120),
  designation: z.string().trim().max(120).nullable().optional(),
  phone_e164: z.string().trim().min(6).max(40),
  email: z.string().trim().max(160).nullable().optional(),
  is_whatsapp_active: z.boolean().optional(),
});

const PatchFactorySchema = z.object({
  registered_name: z.string().trim().min(2).max(180).optional(),
  entity_classification: z.string().trim().min(2).max(120).optional(),
  primary_sector: z.string().trim().min(2).max(120).optional(),
  industrial_cluster: z.string().trim().min(2).max(120).optional(),
  physical_address: z.string().trim().max(400).nullable().optional(),
  workforce_size: z.string().trim().max(80).nullable().optional(),
  website_or_fb: z.string().trim().max(240).nullable().optional(),
  core_products: z.string().trim().min(2).max(1000).optional(),
  export_status: z.string().trim().max(120).nullable().optional(),
  moq_lead_time: z.string().trim().max(160).nullable().optional(),
  monthly_capacity: z.string().trim().max(160).nullable().optional(),
  certifications: z.array(z.string()).optional(),
  machinery_observed: z.string().trim().max(1000).nullable().optional(),
  raw_materials: z.string().trim().max(1000).nullable().optional(),
  vendor_needs: z.array(z.string()).optional(),
  power_roof_profile: z.string().trim().max(400).nullable().optional(),
  whatsapp_opt_in: z.enum(["Yes", "No"]).optional(),
  status: z
    .enum(["pending_audit", "approved", "rejected", "flagged_broker", "needs_refresh"])
    .optional(),
  audit_notes: z.string().trim().max(1000).nullable().optional(),
  gps_lat: z.number().min(-90).max(90).nullable().optional(),
  gps_lng: z.number().min(-180).max(180).nullable().optional(),
  contacts: z.array(ContactPatchSchema).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Authentication required." }, { status: 401 });
  }
  if (!hasAnyPermission(session.authz, ["factories.edit", "audits.decide"])) {
    return NextResponse.json(
      { ok: false, message: "Missing factories.edit or audits.decide permission." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchFactorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid factory update." },
      { status: 400 }
    );
  }

  const result = await updateFactoryAdmin({ id, ...parsed.data });
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  const shouldReEnrich = Boolean(
    parsed.data.registered_name !== undefined ||
      parsed.data.primary_sector !== undefined ||
      parsed.data.core_products !== undefined ||
      parsed.data.certifications !== undefined
  );

  if (shouldReEnrich) {
    after(async () => {
      try {
        await enrichFactoryById(id);
      } catch (err) {
        console.error("[admin/factories PATCH] embedding refresh failed:", err);
      }
    });
  }

  await recordAdminAuditLog({
    actorId: session.user.id,
    actorName: session.user.full_name,
    action: "factory.updated",
    targetType: "factory",
    targetId: result.factory.id,
    targetLabel: `${result.factory.factory_code} • ${result.factory.registered_name}`,
    metadata: {
      status: result.factory.status,
      fields: Object.keys(parsed.data),
    },
  });

  return NextResponse.json({ ok: true, factory: result.factory });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("factories.delete");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const result = await deleteFactoryAdmin(id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "factory.deleted",
    targetType: "factory",
    targetId: id,
    targetLabel: `${result.factoryCode} • ${result.registeredName}`,
  });

  return NextResponse.json({ ok: true, factoryCode: result.factoryCode });
}
