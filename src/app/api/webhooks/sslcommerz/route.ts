import { NextResponse, type NextRequest } from "next/server";
import { BILLING_PLANS } from "@/lib/billing/credits";
import {
  isSSLCommerzConfigured,
  verifySSLCommerzSignature,
} from "@/lib/billing/sslcommerz";
import { applyCreditTopUp } from "@/lib/data/repository";
import { isDemoModeEnabled } from "@/lib/supabase/config";

export async function POST(request: NextRequest) {
  if (!isSSLCommerzConfigured() && !isDemoModeEnabled()) {
    return NextResponse.json(
      { ok: false, message: "SSLCommerz webhook is not configured." },
      { status: 503 }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ ok: false, message: "Invalid IPN form body." }, { status: 400 });
  }

  const payload: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    payload[k] = String(v);
  }

  if (isSSLCommerzConfigured() && !verifySSLCommerzSignature(payload)) {
    return NextResponse.json({ ok: false, message: "Invalid SSLCommerz signature." }, { status: 401 });
  }

  if (payload.status !== "VALID" && payload.status !== "VALIDATED") {
    return NextResponse.json({ ok: true, ignored: true, status: payload.status });
  }

  const userId = payload.value_a;
  const planId = payload.value_b;
  const plan = BILLING_PLANS[planId];
  if (!userId || !plan) {
    return NextResponse.json({ ok: false, message: "Unknown user or plan." }, { status: 400 });
  }

  const result = await applyCreditTopUp({
    userId,
    credits: plan.credits,
    tier: plan.tier,
    gateway: "sslcommerz",
    referenceId: payload.tran_id || `ssl-${Date.now()}`,
    currency: "BDT",
    amount: plan.amount,
    description: `${plan.name} via SSLCommerz`,
  });

  return NextResponse.json({ ok: true, result });
}
