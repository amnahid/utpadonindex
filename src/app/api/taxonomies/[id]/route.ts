import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { deleteTaxonomyOption, reviewTaxonomyOption } from "@/lib/data/repository";

const PatchSchema = z.object({
  action: z.enum(["approve", "reject"]),
  reviewNotes: z.string().trim().max(400).optional(),
  is_broker_risk: z.boolean().optional(),
  label: z.string().trim().min(2).max(100).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ ok: false, message: "Admin authorization required." }, { status: 401 });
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
    is_broker_risk: parsed.data.is_broker_risk,
    label: parsed.data.label,
    adminId: session.user.id,
  });

  if (!updated) {
    return NextResponse.json({ ok: false, message: "Option not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, option: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ ok: false, message: "Admin authorization required." }, { status: 401 });
  }

  const { id } = await context.params;
  const ok = await deleteTaxonomyOption(id);
  if (!ok) {
    return NextResponse.json({ ok: false, message: "Option not found or could not delete." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
