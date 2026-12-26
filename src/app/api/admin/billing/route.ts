import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { getAdminBillingOverview } from "@/lib/data/repository";

export async function GET() {
  const auth = await requirePermission("billing.view");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const billing = await getAdminBillingOverview();
  return NextResponse.json({ ok: true, billing });
}
