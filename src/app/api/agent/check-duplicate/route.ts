import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkNearbyDuplicate } from "@/lib/data/repository";
import { DUPLICATE_RADIUS_M } from "@/lib/billing/credits";

const Schema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: z.number().min(5).max(500).optional(),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid GPS coordinates." }, { status: 400 });
  }

  const radius = parsed.data.radiusM ?? DUPLICATE_RADIUS_M;
  const duplicates = await checkNearbyDuplicate(parsed.data.lat, parsed.data.lng, radius);
  return NextResponse.json({
    ok: true,
    radiusM: radius,
    hasDuplicate: duplicates.length > 0,
    duplicates,
  });
}
