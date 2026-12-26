import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { getAdminOverviewStats } from "@/lib/data/repository";

export async function GET() {
  const auth = await requirePermission("admin.access");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const stats = await getAdminOverviewStats();
  return NextResponse.json({ ok: true, stats });
}
