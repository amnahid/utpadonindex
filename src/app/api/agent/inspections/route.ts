import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { getPlatformSettings, listAgentInspections } from "@/lib/data/repository";

export async function GET() {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const [inspections, settings] = await Promise.all([
    listAgentInspections(session.user.id),
    getPlatformSettings(),
  ]);

  return NextResponse.json({
    ok: true,
    inspections,
    inspection_payout_bdt: settings.inspection_payout_bdt,
  });
}
