import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { BILLING_PLANS } from "@/lib/billing/credits";
import {
  createPaddleCheckoutUrl,
  isPaddleConfigured,
} from "@/lib/billing/paddle";
import { applyCreditTopUp } from "@/lib/data/repository";
import { isDemoModeEnabled } from "@/lib/supabase/config";

const Schema = z.object({
  planId: z.enum(["BUYER_PRO_USD", "LIVE_INSPECTION_USD"]),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "buyer" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Buyer authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid USD plan." }, { status: 400 });
  }

  if (!isPaddleConfigured() && !isDemoModeEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        error: "PAYMENT_GATEWAY_NOT_CONFIGURED",
        message: "Paddle payment gateway is not configured yet.",
      },
      { status: 503 }
    );
  }

  const plan = BILLING_PLANS[parsed.data.planId];
  const checkout = await createPaddleCheckoutUrl({
    planId: plan.id,
    amountUsd: plan.amount,
    userId: session.user.id,
    description: plan.name,
  });

  if (checkout.simulated && isDemoModeEnabled() && plan.credits > 0) {
    await applyCreditTopUp({
      userId: session.user.id,
      credits: plan.credits,
      tier: plan.tier,
      gateway: "paddle",
      referenceId: checkout.transactionId,
      currency: "USD",
      amount: plan.amount,
      description: `${plan.name} (Demo Paddle USD MoR)`,
    });
  }

  return NextResponse.json(checkout);
}
