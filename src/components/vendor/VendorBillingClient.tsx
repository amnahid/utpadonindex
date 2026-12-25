"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Coins, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { BILLING_PLANS } from "@/lib/billing/credits";
import type { CreditTransaction, CreditWallet } from "@/types/domain";
import { formatBDT, formatDhakaDateTime } from "@/lib/utils";

export function VendorBillingClient({
  wallet,
  transactions,
}: {
  wallet: CreditWallet;
  transactions: CreditTransaction[];
}) {
  const router = useRouter();
  const [busyPlan, setBusyPlan] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const plans = [BILLING_PLANS.VENDOR_PRO_BDT, BILLING_PLANS.VENDOR_TOPUP_BDT];

  async function checkout(planId: "VENDOR_PRO_BDT" | "VENDOR_TOPUP_BDT") {
    setBusyPlan(planId);
    setMessage(null);
    const res = await fetch("/api/billing/sslcommerz/init", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      simulated?: boolean;
      gatewayUrl?: string;
      message?: string;
    };
    if (!res.ok || !json.ok) {
      setMessage(json.message || "Checkout failed.");
      setBusyPlan(null);
      return;
    }

    if (json.simulated) {
      setMessage(
        `Demo SSLCommerz payment confirmed! Added ${BILLING_PLANS[planId].credits} credits to your wallet.`
      );
      router.refresh();
    } else if (json.gatewayUrl) {
      window.location.href = json.gatewayUrl;
    }
    setBusyPlan(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">BDT Credit Wallet & SSLCommerz</h1>
          <p className="text-sm text-slate-600">
            Pay seamlessly with bKash, Nagad, Rocket, or local Visa/Mastercard.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3">
          <Coins className="h-6 w-6 text-emerald-700" />
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Current Balance
            </div>
            <div className="text-2xl font-extrabold text-emerald-950 tabular-nums">
              {wallet.balance} credits
            </div>
          </div>
        </div>
      </div>

      {message && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
          {message}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">{plan.name}</h2>
                <Badge tone="emerald">+{plan.credits} credits</Badge>
              </div>
              <div className="text-3xl font-extrabold text-slate-950 mt-1">
                {formatBDT(plan.amount)}
                <span className="text-sm font-normal text-slate-500 ml-1">
                  {plan.interval === "monthly" ? "/ month" : "one-time"}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-2 text-sm text-slate-700">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="w-full"
                onClick={() => checkout(plan.id as "VENDOR_PRO_BDT" | "VENDOR_TOPUP_BDT")}
                disabled={busyPlan !== null}
              >
                <CreditCard className="h-4 w-4" />
                {busyPlan === plan.id
                  ? "Connecting SSLCommerz..."
                  : `Pay ${formatBDT(plan.amount)} via bKash / SSLCommerz`}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-base font-bold text-slate-900">Credit Ledger History</h2>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Description</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Gateway</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Credits</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {transactions.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{t.description}</td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-600">{t.gateway}</td>
                  <td className="px-4 py-3 font-bold tabular-nums">
                    <span className={t.credits_delta >= 0 ? "text-emerald-700" : "text-slate-700"}>
                      {t.credits_delta >= 0 ? `+${t.credits_delta}` : t.credits_delta}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDhakaDateTime(t.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
