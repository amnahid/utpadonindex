import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import {
  getIntegrationReadiness,
  getPlatformSettings,
  recordAdminAuditLog,
  updatePlatformSettings,
} from "@/lib/data/repository";

const PatchSettingsSchema = z.object({
  agent_payout_bdt: z.number().int().min(0).max(50000).optional(),
  inspection_payout_bdt: z.number().int().min(0).max(100000).optional(),
  vendor_spam_cap_30d: z.number().int().min(1).max(100).optional(),
  max_gps_accuracy_m: z.number().int().min(10).max(5000).optional(),
  duplicate_radius_m: z.number().int().min(5).max(5000).optional(),
  phone_audit_sample_pct: z.number().int().min(0).max(100).optional(),
  whatsapp_refresh_days: z.number().int().min(7).max(365).optional(),
  inspection_fee_usd: z.number().int().min(0).max(5000).optional(),
  broker_risk_alert_threshold: z.number().min(0).max(1).optional(),
});

export async function GET() {
  const auth = await requirePermission("admin.access");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const settings = await getPlatformSettings();
  const readiness = getIntegrationReadiness();
  return NextResponse.json({ ok: true, settings, readiness });
}

export async function PATCH(request: NextRequest) {
  const auth = await requirePermission("settings.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid settings payload." },
      { status: 400 }
    );
  }

  const result = await updatePlatformSettings(parsed.data, auth.session.user.id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "settings.updated",
    targetType: "settings",
    targetId: "platform_settings",
    targetLabel: "Platform Operational Guardrails",
    metadata: parsed.data,
  });

  return NextResponse.json({ ok: true, settings: result.settings });
}
