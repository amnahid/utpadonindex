import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { findNearbyFactoriesForAgent } from "@/lib/data/repository";

const Schema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radiusM: z.number().min(100).max(25000).optional(),
  cluster: z.string().max(120).optional(),
  refreshOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid radar query." }, { status: 400 });
  }

  const factories = await findNearbyFactoriesForAgent(parsed.data);
  return NextResponse.json({ ok: true, count: factories.length, factories });
}
