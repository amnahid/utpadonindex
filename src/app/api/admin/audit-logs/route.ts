import { NextResponse, type NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { listAdminAuditLogs } from "@/lib/data/repository";

export async function GET(request: NextRequest) {
  const auth = await requirePermission("audit_logs.view");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const sp = request.nextUrl.searchParams;
  const rawLimit = Number(sp.get("limit") || "100");
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(250, Math.round(rawLimit))) : 100;

  const logs = await listAdminAuditLogs({
    limit,
    q: sp.get("q") || undefined,
    targetType: sp.get("targetType") || undefined,
    action: sp.get("action") || undefined,
  });

  return NextResponse.json({ ok: true, logs });
}
