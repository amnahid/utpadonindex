import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import {
  auditFactoryDecision,
  enrichFactoryById,
  recordAdminAuditLog,
} from "@/lib/data/repository";

const Schema = z.object({
  factoryId: z.string().min(2),
  action: z.enum(["approve", "reject", "flag_broker"]),
  auditNotes: z.string().max(1000).default(""),
});

export async function POST(request: NextRequest) {
  const auth = await requirePermission("audits.decide");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid audit action." }, { status: 400 });
  }

  const updated = await auditFactoryDecision({
    factoryId: parsed.data.factoryId,
    action: parsed.data.action,
    auditNotes: parsed.data.auditNotes,
    adminId: auth.session.user.id,
  });

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: `factory.${parsed.data.action}`,
    targetType: "factory",
    targetId: updated.id,
    targetLabel: `${updated.factory_code} • ${updated.registered_name}`,
    metadata: { audit_notes: parsed.data.auditNotes },
  });

  if (parsed.data.action === "approve") {
    after(async () => {
      try {
        await enrichFactoryById(updated.id);
      } catch (err) {
        console.error("[admin/audit] embedding refresh failed:", err);
      }
    });
  }

  return NextResponse.json({ ok: true, factory: updated });
}
