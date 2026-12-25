import { NextResponse, after, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { auditFactoryDecision, enrichFactoryById } from "@/lib/data/repository";

const Schema = z.object({
  factoryId: z.string().min(2),
  action: z.enum(["approve", "reject", "flag_broker"]),
  auditNotes: z.string().max(1000).default(""),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ ok: false, message: "Admin authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid audit action." }, { status: 400 });
  }

  const updated = await auditFactoryDecision({
    factoryId: parsed.data.factoryId,
    action: parsed.data.action,
    auditNotes: parsed.data.auditNotes,
    adminId: session.user.id,
  });

  if (parsed.data.action === "approve") {
    after(async () => {
      try {
        await enrichFactoryById(updated.id);
      } catch (err) {
        console.error("[admin/audit] embedding refresh failed:", err);
      }
    });
  }

  return NextResponse.json({ ok: true, factory: updated });
}
