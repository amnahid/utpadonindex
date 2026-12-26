import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { getAgentProfile, updateAgentProfile } from "@/lib/data/repository";

const PatchProfileSchema = z.object({
  full_name: z.string().min(2).max(120).optional(),
  phone: z.string().max(30).nullable().optional(),
  primary_cluster: z.string().max(120).nullable().optional(),
  payout_method: z.enum(["bkash", "nagad", "bank"]).nullable().optional(),
  payout_account: z.string().max(80).nullable().optional(),
  payout_account_name: z.string().max(120).nullable().optional(),
  daily_visit_target: z.number().int().min(1).max(50).optional(),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const profile = await getAgentProfile(session.user.id);
  return NextResponse.json({ ok: true, profile: profile ?? session.user });
}

export async function PATCH(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid profile payload." },
      { status: 400 }
    );
  }

  const result = await updateAgentProfile(session.user.id, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  return NextResponse.json({ ok: true, profile: result.profile });
}
