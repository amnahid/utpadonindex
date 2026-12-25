import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { createInspectionRequest, listInspections } from "@/lib/data/repository";

const CreateSchema = z.object({
  factoryId: z.string().min(2),
  preferredWindow: z.string().min(3),
  checklistNotes: z.string().max(1000).default(""),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }
  const inspections = await listInspections(
    session.user.role === "admin" ? undefined : session.user.id
  );
  return NextResponse.json({ ok: true, inspections });
}

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "buyer" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Buyer authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid inspection request." }, { status: 400 });
  }

  const record = await createInspectionRequest({
    buyer: session.user,
    factoryId: parsed.data.factoryId,
    preferredWindow: parsed.data.preferredWindow,
    checklistNotes: parsed.data.checklistNotes,
    paymentReference: `txn_insp_${Date.now()}`,
  });

  return NextResponse.json({ ok: true, inspection: record });
}
