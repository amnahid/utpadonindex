import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import {
  deleteTaxonomyOption,
  recordAdminAuditLog,
  reviewTaxonomyOption,
} from "@/lib/data/repository";

const PatchSchema = z.object({
  action: z.enum(["approve", "reject", "update"]),
  reviewNotes: z.string().trim().max(400).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  is_broker_risk: z.boolean().optional(),
  label: z.string().trim().min(2).max(100).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("taxonomies.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid review action." }, { status: 400 });
  }

  const updated = await reviewTaxonomyOption({
    id,
    action: parsed.data.action,
    reviewNotes: parsed.data.reviewNotes,
    description: parsed.data.description,
    is_broker_risk: parsed.data.is_broker_risk,
    label: parsed.data.label,
    adminId: auth.session.user.id,
  });

  if (!updated) {
    return NextResponse.json({ ok: false, message: "Option not found." }, { status: 404 });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: `taxonomy.${parsed.data.action}`,
    targetType: "taxonomy",
    targetId: updated.id,
    targetLabel: updated.label,
    metadata: { category: updated.category },
  });

  return NextResponse.json({ ok: true, option: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("taxonomies.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const ok = await deleteTaxonomyOption(id);
  if (!ok) {
    return NextResponse.json({ ok: false, message: "Option not found or could not delete." }, { status: 404 });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "taxonomy.deleted",
    targetType: "taxonomy",
    targetId: id,
    targetLabel: id,
  });

  return NextResponse.json({ ok: true });
}
