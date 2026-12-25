"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Coins, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { BILLING_PLANS } from "@/lib/billing/credits";
import type { CreditTransaction, CreditWallet } from "@/types/domain";
import { formatDhakaDateTime, formatUSD } from "@/lib/utils";

export function BuyerBillingClient({
  wallet,
  transactions,
}: {
  wallet: CreditWallet;
  transactions: CreditTransaction[];
}) {
  const router = useRouter();
  const [busyPlan, setBusyPlan] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const plans = [BILLING_PLANS.BUYER_PRO_USD, BILLING_PLANS.LIVE_INSPECTION_USD];

  async function handleCheckout(planId: "BUYER_PRO_USD" | "LIVE_INSPECTION_USD") {
    setBusyPlan(planId);
    setMessage(null);
    const res = await fetch("/api/billing/paddle/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      simulated?: boolean;
      checkoutUrl?: string;
      message?: string;
    };
    if (!res.ok || !json.ok) {
      setMessage(json.message || "Paddle checkout failed.");
      setBusyPlan(null);
      return;
    }

    if (json.simulated) {
      const added = BILLING_PLANS[planId].credits;
      setMessage(
        added > 0
          ? `Demo Paddle payment confirmed! Added ${added} direct factory unlock credits.`
          : "Demo Paddle $199 live inspection voucher activated! Visit Inspections tab to schedule."
      );
      router.refresh();
    } else if (json.checkoutUrl) {
      window.location.href = json.checkoutUrl;
    }
    setBusyPlan(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">USD Subscriptions & Paddle MoR</h1>
          <p className="text-sm text-slate-600">
            Global cards, Apple Pay & invoices with automated VAT/sales tax handling via Paddle.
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
                {plan.credits > 0 ? (
                  <Badge tone="emerald">+{plan.credits} credits</Badge>
                ) : (
                  <Badge tone="blue">48h Dispatch</Badge>
                )}
              </div>
              <div className="text-3xl font-extrabold text-slate-950 mt-1">
                {formatUSD(plan.amount)}
                <span className="text-sm font-normal text-slate-500 ml-1">
                  {plan.interval === "monthly" ? "/ month" : "per audit"}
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
                variant={plan.id === "LIVE_INSPECTION_USD" ? "dark" : "primary"}
                className="w-full"
                onClick={() => handleCheckout(plan.id as "BUYER_PRO_USD" | "LIVE_INSPECTION_USD")}
                disabled={busyPlan !== null}
              >
                <Globe2 className="h-4 w-4" />
                {busyPlan === plan.id ? "Opening Paddle..." : `Checkout ${formatUSD(plan.amount)} USD`}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-base font-bold text-slate-900">Billing & Unlock Ledger</h2>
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
