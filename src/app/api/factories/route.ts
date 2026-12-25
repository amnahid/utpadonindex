import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { listFactories } from "@/lib/data/repository";
import type { VerificationStatus } from "@/types/domain";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  const sp = request.nextUrl.searchParams;

  const factories = await listFactories(
    {
      q: sp.get("q") || undefined,
      sector: sp.get("sector") || undefined,
      cluster: sp.get("cluster") || undefined,
      certification: sp.get("certification") || undefined,
      vendorNeed: sp.get("vendorNeed") || undefined,
      exportMarket: sp.get("exportMarket") || undefined,
      machinery: sp.get("machinery") || undefined,
      rawMaterial: sp.get("rawMaterial") || undefined,
      status: (sp.get("status") as VerificationStatus | "all") || undefined,
      includeEvidence: sp.get("includeEvidence") === "true" && session?.user.role === "admin",
    },
    {
      userId: session?.user.id ?? null,
      role: session?.user.role ?? "public",
    }
  );

  return NextResponse.json({ ok: true, count: factories.length, factories });
}
