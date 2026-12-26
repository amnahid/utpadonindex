import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { recordAdminAuditLog } from "@/lib/data/repository";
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
  z.object({
    action: z.literal("unhold"),
    payoutId: z.string().min(2),
    notes: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("adjust_amount"),
    payoutId: z.string().min(2),
    amountBdt: z.number().int().min(0).max(50000),
    notes: z.string().max(400).optional(),
  }),
]);

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid payout action." }, { status: 400 });
  }

  const neededPerm =
    parsed.data.action === "phone_audit" ? "payouts.audit_phone" : "payouts.release";
  const auth = await requirePermission(neededPerm);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }
  const session = auth.session;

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
      await recordAdminAuditLog({
        actorId: session.user.id,
        actorName: session.user.full_name,
        action: `payout.phone_audit_${parsed.data.result}`,
        targetType: "payout",
        targetId: parsed.data.payoutId,
        targetLabel: `${payout.factory_code || payout.factory_id} (${payout.agent_code || "agent"})`,
        metadata: { notes: parsed.data.notes ?? null },
      });
      return NextResponse.json({ ok: true, payout });
    } else if (parsed.data.action === "unhold") {
      const { data: existing } = await supabase
        .from("agent_payouts")
        .select("id, phone_audit_status")
        .eq("id", parsed.data.payoutId)
        .maybeSingle();
      if (!existing) {
        return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
      }
      const nextPhoneStatus =
        existing.phone_audit_status === "failed" ? "passed" : existing.phone_audit_status;
      const { data: updated, error } = await supabase
        .from("agent_payouts")
        .update({
          status: "pending",
          phone_audit_status: nextPhoneStatus,
          phone_audit_notes: parsed.data.notes?.trim() || "Hold lifted by Super Admin.",
        })
        .eq("id", parsed.data.payoutId)
        .select("*, factories(factory_code, registered_name), profiles(full_name, agent_code)")
        .maybeSingle();

      if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      if (!updated) return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });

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
      await recordAdminAuditLog({
        actorId: session.user.id,
        actorName: session.user.full_name,
        action: "payout.unheld",
        targetType: "payout",
        targetId: payout.id,
        targetLabel: `${payout.factory_code || payout.factory_id} (${payout.agent_code || "agent"})`,
        metadata: { notes: payout.phone_audit_notes ?? null },
      });
      return NextResponse.json({ ok: true, payout });
    } else if (parsed.data.action === "adjust_amount") {
      const { data: existing } = await supabase
        .from("agent_payouts")
        .select("id, status")
        .eq("id", parsed.data.payoutId)
        .maybeSingle();
      if (!existing) {
        return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
      }
      if (existing.status === "paid") {
        return NextResponse.json(
          { ok: false, message: "Cannot adjust the amount of an already paid payout." },
          { status: 409 }
        );
      }
      const { data: updated, error } = await supabase
        .from("agent_payouts")
        .update({
          amount_bdt: parsed.data.amountBdt,
          ...(parsed.data.notes !== undefined ? { phone_audit_notes: parsed.data.notes.trim() || null } : {}),
        })
        .eq("id", parsed.data.payoutId)
        .select("*, factories(factory_code, registered_name), profiles(full_name, agent_code)")
        .maybeSingle();

      if (error) return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
      if (!updated) return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });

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
      await recordAdminAuditLog({
        actorId: session.user.id,
        actorName: session.user.full_name,
        action: "payout.adjusted",
        targetType: "payout",
        targetId: payout.id,
        targetLabel: `${payout.factory_code || payout.factory_id} → ৳${payout.amount_bdt}`,
        metadata: { amount_bdt: payout.amount_bdt, notes: parsed.data.notes ?? null },
      });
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
      const paidCount = (updatedRows ?? []).length;
      await recordAdminAuditLog({
        actorId: session.user.id,
        actorName: session.user.full_name,
        action: "payout.batch_released",
        targetType: "payout",
        targetLabel: `${paidCount} payouts released`,
        metadata: { payout_ids: parsed.data.payoutIds },
      });
      return NextResponse.json({ ok: true, paidCount });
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
    await recordAdminAuditLog({
      actorId: session.user.id,
      actorName: session.user.full_name,
      action: `payout.phone_audit_${data.result}`,
      targetType: "payout",
      targetId: p.id,
      targetLabel: `${p.factory_code || p.factory_id} (${p.agent_code || "agent"})`,
      metadata: { notes: p.phone_audit_notes ?? null },
    });
    return NextResponse.json({ ok: true, payout: p });
  } else if (data.action === "unhold") {
    const p = store.payouts.find((item) => item.id === data.payoutId);
    if (!p) return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
    p.status = "pending";
    if (p.phone_audit_status === "failed") p.phone_audit_status = "passed";
    p.phone_audit_notes = data.notes?.trim() || "Hold lifted by Super Admin.";
    await recordAdminAuditLog({
      actorId: session.user.id,
      actorName: session.user.full_name,
      action: "payout.unheld",
      targetType: "payout",
      targetId: p.id,
      targetLabel: `${p.factory_code || p.factory_id} (${p.agent_code || "agent"})`,
      metadata: { notes: p.phone_audit_notes },
    });
    return NextResponse.json({ ok: true, payout: p });
  } else if (data.action === "adjust_amount") {
    const p = store.payouts.find((item) => item.id === data.payoutId);
    if (!p) return NextResponse.json({ ok: false, message: "Payout not found." }, { status: 404 });
    if (p.status === "paid") {
      return NextResponse.json(
        { ok: false, message: "Cannot adjust the amount of an already paid payout." },
        { status: 409 }
      );
    }
    p.amount_bdt = data.amountBdt;
    if (data.notes !== undefined) p.phone_audit_notes = data.notes.trim() || null;
    await recordAdminAuditLog({
      actorId: session.user.id,
      actorName: session.user.full_name,
      action: "payout.adjusted",
      targetType: "payout",
      targetId: p.id,
      targetLabel: `${p.factory_code || p.factory_id} → ৳${p.amount_bdt}`,
      metadata: { amount_bdt: p.amount_bdt, notes: data.notes ?? null },
    });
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
    await recordAdminAuditLog({
      actorId: session.user.id,
      actorName: session.user.full_name,
      action: "payout.batch_released",
      targetType: "payout",
      targetLabel: `${count} payouts released`,
      metadata: { payout_ids: data.payoutIds },
    });
    return NextResponse.json({ ok: true, paidCount: count });
  }
}
