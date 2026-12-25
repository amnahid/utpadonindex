import Link from "next/link";
import { CheckCircle2, ArrowRight, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { BILLING_PLANS } from "@/lib/billing/credits";
import { formatBDT, formatUSD } from "@/lib/utils";

export default function PricingPage() {
  const vendorPlans = [BILLING_PLANS.VENDOR_PRO_BDT, BILLING_PLANS.VENDOR_TOPUP_BDT];
  const buyerPlans = [BILLING_PLANS.BUYER_PRO_USD, BILLING_PLANS.LIVE_INSPECTION_USD];

  return (
    <div className="min-h-screen bg-[#f6f8f7]">
      <header className="border-b border-[#dde5e1] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandLogo href="/" subtitle="Dual-Currency Pricing" />
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm font-medium text-slate-700 hover:text-emerald-800">
              Home
            </Link>
            <Link
              href="/login"
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="text-center max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Unified Credit Ledger • Dual-Currency Billing
          </span>
          <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
            Built for both Dhaka B2B vendors and global sourcing buyers.
          </h1>
          <p className="mt-3 text-slate-600 text-sm sm:text-base">
            Pay locally in <strong>BDT via SSLCommerz</strong> (bKash, Nagad, Rocket) or globally in <strong>USD via Paddle</strong> (Merchant of Record handling VAT/sales tax).
          </p>
        </div>

        {/* Local BDT */}
        <section className="mt-12">
          <div className="flex items-baseline justify-between border-b border-[#dde5e1] pb-3 mb-6">
            <h2 className="text-xl font-bold text-slate-900">Local B2B Industrial Vendors (BDT)</h2>
            <span className="text-xs font-semibold text-emerald-700">Gateway: SSLCommerz (bKash / Nagad / Cards)</span>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {vendorPlans.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-col rounded-2xl border border-[#dde5e1] bg-white p-6 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                  {plan.badge && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-4xl font-extrabold text-slate-950">
                    {formatBDT(plan.amount)}
                  </span>
                  <span className="text-sm text-slate-500">
                    {plan.interval === "monthly" ? "/ month" : "one-time pack"}
                  </span>
                </div>
                <ul className="mt-6 space-y-2.5 text-sm text-slate-700 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/vendor/billing"
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Open Vendor Portal
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Global USD */}
        <section className="mt-14">
          <div className="flex items-baseline justify-between border-b border-[#dde5e1] pb-3 mb-6">
            <h2 className="text-xl font-bold text-slate-900">Global Sourcing Buyers (USD)</h2>
            <span className="text-xs font-semibold text-emerald-700">Gateway: Paddle (Merchant of Record)</span>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {buyerPlans.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-col rounded-2xl border border-[#dde5e1] bg-white p-6 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                  {plan.badge && (
                    <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-4xl font-extrabold text-slate-950">
                    {formatUSD(plan.amount)}
                  </span>
                  <span className="text-sm text-slate-500">
                    {plan.interval === "monthly" ? "/ month" : "per live audit"}
                  </span>
                </div>
                <ul className="mt-6 space-y-2.5 text-sm text-slate-700 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.id === "LIVE_INSPECTION_USD" ? "/buyer/inspections" : "/buyer/billing"}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  {plan.id === "LIVE_INSPECTION_USD" ? "Book 48h Inspection" : "Open Buyer Portal"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
