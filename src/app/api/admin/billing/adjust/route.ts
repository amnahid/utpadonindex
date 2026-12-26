import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { adminAdjustUserWallet, recordAdminAuditLog } from "@/lib/data/repository";

const AdjustSchema = z
  .object({
    userId: z.string().min(2),
    creditsDelta: z.number().int().min(-10000).max(10000).default(0),
    description: z.string().trim().min(3, "Reason must be at least 3 characters.").max(240),
    tier: z.enum(["free", "vendor_pro_bdt", "buyer_pro_usd"]).nullable().optional(),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
  })
  .refine((data) => data.creditsDelta !== 0 || data.tier !== undefined && data.tier !== null, {
    message: "Provide a non-zero credit adjustment or a subscription tier change.",
  });

export async function POST(request: NextRequest) {
  const auth = await requirePermission("billing.adjust");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = AdjustSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid wallet adjustment payload." },
      { status: 400 }
    );
  }

  const result = await adminAdjustUserWallet({
    userId: parsed.data.userId,
    creditsDelta: parsed.data.creditsDelta,
    description: parsed.data.description,
    tier: parsed.data.tier,
    expiresInDays: parsed.data.expiresInDays,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "billing.wallet_adjusted",
    targetType: "billing",
    targetId: parsed.data.userId,
    targetLabel: `${parsed.data.creditsDelta >= 0 ? "+" : ""}${parsed.data.creditsDelta} credits${
      parsed.data.tier ? ` • tier: ${parsed.data.tier}` : ""
    }`,
    metadata: {
      credits_delta: parsed.data.creditsDelta,
      tier: parsed.data.tier ?? null,
      new_balance: result.balance,
      description: parsed.data.description,
    },
  });

  return NextResponse.json({
    ok: true,
    balance: result.balance,
    subscription_tier: result.subscription_tier,
    subscription_expires_at: result.subscription_expires_at,
  });
}
