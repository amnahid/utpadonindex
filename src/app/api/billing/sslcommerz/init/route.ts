import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { BILLING_PLANS } from "@/lib/billing/credits";
import { initiateSSLCommerzPayment } from "@/lib/billing/sslcommerz";
import { applyCreditTopUp } from "@/lib/data/repository";

const Schema = z.object({
  planId: z.enum(["VENDOR_PRO_BDT", "VENDOR_TOPUP_BDT"]),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "vendor" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Vendor authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid BDT plan." }, { status: 400 });
  }

  const plan = BILLING_PLANS[parsed.data.planId];
  const tranId = `UIX-SSL-${Date.now()}`;

  const init = await initiateSSLCommerzPayment({
    tranId,
    amountBdt: plan.amount,
    productName: plan.name,
    customerName: session.user.full_name,
    customerEmail: session.user.email || "vendor@utpadonindex.com",
    customerPhone: session.user.phone || "+8801700000000",
    userId: session.user.id,
    planId: plan.id,
  });

  if (init.simulated) {
    await applyCreditTopUp({
      userId: session.user.id,
      credits: plan.credits,
      tier: plan.tier,
      gateway: "sslcommerz",
      referenceId: tranId,
      currency: "BDT",
      amount: plan.amount,
      description: `${plan.name} (Demo SSLCommerz bKash/Nagad)`,
    });
  }

  return NextResponse.json({ ...init, tranId });
}
