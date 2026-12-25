import { NextResponse, type NextRequest } from "next/server";
import { BILLING_PLANS } from "@/lib/billing/credits";
import {
  isPaddleConfigured,
  verifyPaddleWebhookSignature,
} from "@/lib/billing/paddle";
import { applyCreditTopUp } from "@/lib/data/repository";
import { isDemoModeEnabled } from "@/lib/supabase/config";

export async function POST(request: NextRequest) {
  const hasWebhookSecret = Boolean(process.env.PADDLE_WEBHOOK_SECRET);
  if ((!isPaddleConfigured() || !hasWebhookSecret) && !isDemoModeEnabled()) {
    return NextResponse.json(
      { ok: false, message: "Paddle webhook is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("paddle-signature");

  if ((!isDemoModeEnabled() || hasWebhookSecret) && !verifyPaddleWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ ok: false, message: "Invalid Paddle signature." }, { status: 401 });
  }

  let event: {
    event_type?: string;
    data?: {
      id?: string;
      custom_data?: { user_id?: string; plan_id?: string };
    };
  };
  try {
    event = JSON.parse(rawBody || "{}");
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  if (event.event_type !== "transaction.completed" && event.event_type !== "subscription.activated") {
    return NextResponse.json({ ok: true, ignored: true, event_type: event.event_type });
  }

  const userId = event.data?.custom_data?.user_id;
  const planId = event.data?.custom_data?.plan_id;
  const plan = planId ? BILLING_PLANS[planId] : undefined;

  if (!userId || !plan) {
    return NextResponse.json({ ok: true, skipped: "No matching plan/user custom_data." });
  }

  const result = await applyCreditTopUp({
    userId,
    credits: plan.credits,
    tier: plan.tier,
    gateway: "paddle",
    referenceId: event.data?.id || `pdl-${Date.now()}`,
    currency: "USD",
    amount: plan.amount,
    description: `${plan.name} via Paddle MoR`,
  });

  return NextResponse.json({ ok: true, result });
}
