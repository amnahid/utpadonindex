import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { listActiveAgents, listInspections } from "@/lib/data/repository";

export async function GET() {
  const auth = await requirePermission("inspections.view");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const [inspections, activeAgents] = await Promise.all([
    listInspections(),
    listActiveAgents(),
  ]);

  return NextResponse.json({ ok: true, inspections, activeAgents });
}
