import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { getDemoStore } from "@/lib/demo/store";
import { isDemoModeEnabled, isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AgentPayout } from "@/types/domain";

const Schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("phone_audit"),
    payoutId: z.string().min(2),
    result: z.enum(["passed", "failed"]),
    notes: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("batch_pay"),
    payoutIds: z.array(z.string()).min(1),
  }),
]);

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "admin") {
    return NextResponse.json({ ok: false, message: "Admin authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid payout action." }, { status: 400 });
  }

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    if (parsed.data.action === "phone_audit") {
      const { data: updated, error } = await supabase
        .from("agent_payouts")
        .update({
          phone_audit_status: parsed.data.result,
          phone_audit_notes: parsed.data.notes ?? null,
          status: parsed.data.result === "failed" ? "held" : "pending",
        })
        .eq("id", parsed.data.payoutId)
        .select("*, factories(factory_code, registered_name), profiles(full_name, agent_code)")
        .maybeSingle();

      if (error) {
        return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      }
      if (!updated) {
        return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
      }

      const row = updated as Record<string, unknown>;
      const f = row.factories as { factory_code?: string; registered_name?: string } | null;
      const p = row.profiles as { full_name?: string; agent_code?: string | null } | null;
      const payout: AgentPayout = {
        ...(row as unknown as AgentPayout),
        factory_code: f?.factory_code,
        factory_name: f?.registered_name,
        agent_name: p?.full_name,
        agent_code: p?.agent_code ?? undefined,
      };
      return NextResponse.json({ ok: true, payout });
    } else {
      const { data: updatedRows, error } = await supabase
        .from("agent_payouts")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .in("id", parsed.data.payoutIds)
        .eq("status", "pending")
        .neq("phone_audit_status", "pending")
        .select("id");

      if (error) {
        return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true, paidCount: (updatedRows ?? []).length });
    }
  }

  if (!isDemoModeEnabled()) {
    return NextResponse.json({ ok: false, message: "Database is not configured." }, { status: 503 });
  }

  const store = getDemoStore();
  const data = parsed.data;
  if (data.action === "phone_audit") {
    const p = store.payouts.find((item) => item.id === data.payoutId);
    if (!p) return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
    p.phone_audit_status = data.result;
    p.phone_audit_notes = data.notes ?? (data.result === "passed" ? "30s verification call passed." : "Call mismatch — payout held.");
    if (data.result === "failed") p.status = "held";
    return NextResponse.json({ ok: true, payout: p });
  } else {
    const now = new Date().toISOString();
    let count = 0;
    for (const id of data.payoutIds) {
      const p = store.payouts.find((item) => item.id === id);
      if (p && p.status === "pending" && p.phone_audit_status !== "pending") {
        p.status = "paid";
        p.paid_at = now;
        count += 1;
      }
    }
    return NextResponse.json({ ok: true, paidCount: count });
  }
}
