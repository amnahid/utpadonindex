import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { enrichFactoryById } from "@/lib/data/repository";

export const maxDuration = 60;

const Schema = z.object({
  factoryId: z.string().min(2),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (
    !session ||
    (session.user.role !== "agent" && !hasPermission(session.authz, "audits.decide"))
  ) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid factoryId." }, { status: 400 });
  }

  const updated = await enrichFactoryById(parsed.data.factoryId);
  if (!updated) {
    return NextResponse.json({ ok: false, message: "Factory not found." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    factoryId: updated.id,
    factory_code: updated.factory_code,
    broker_risk_score: updated.broker_risk_score,
    ai_extracted_json: updated.ai_extracted_json,
  });
}
