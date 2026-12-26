import { NextResponse, type NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { recordAdminAuditLog, resetContactCooldown } from "@/lib/data/repository";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("factories.edit");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const result = await resetContactCooldown(id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "contact.cooldown_reset",
    targetType: "contact",
    targetId: result.contact.id,
    targetLabel: `${result.contact.full_name} (${result.contact.purpose})`,
    metadata: { factory_id: result.contact.factory_id },
  });

  return NextResponse.json({ ok: true, contact: result.contact });
}
