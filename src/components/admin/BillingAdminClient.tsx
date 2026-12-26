"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  Search,
  Download,
  SlidersHorizontal,
  RotateCcw,
  Lock,
  Coins,
  TrendingUp,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { hasPermission } from "@/lib/rbac";
import {
  downloadCsv,
  formatBDT,
  formatDhakaDate,
  formatDhakaDateTime,
  formatUSD,
} from "@/lib/utils";
import type {
  AdminBillingOverview,
  AdminWalletRow,
  SessionAuthz,
  UserRole,
} from "@/types/domain";

type BillingTab = "wallets" | "transactions" | "unlocks";

export function BillingAdminClient({
  initialBilling,
  authz,
}: {
  initialBilling: AdminBillingOverview;
  authz: SessionAuthz;
}) {
  const router = useRouter();
  const [billing, setBilling] = React.useState(initialBilling);
  const [tab, setTab] = React.useState<BillingTab>("wallets");
  const [walletQuery, setWalletQuery] = React.useState("");
  const [walletRole, setWalletRole] = React.useState<UserRole | "all">("all");
  const [txGateway, setTxGateway] = React.useState("all");
  const [txCurrency, setTxCurrency] = React.useState("all");
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Adjust Wallet Modal
  const [adjustTarget, setAdjustTarget] = React.useState<AdminWalletRow | null>(null);
  const [creditsDelta, setCreditsDelta] = React.useState(10);
  const [nextTier, setNextTier] = React.useState<string>("");
  const [expiresDays, setExpiresDays] = React.useState<string>("");
  const [reason, setReason] = React.useState("");

  const canAdjust = hasPermission(authz, "billing.adjust");
  const canResetCooldown = hasPermission(authz, "factories.edit");

  async function refreshBilling() {
    const res = await fetch("/api/admin/billing");
    const json = (await res.json()) as { ok?: boolean; billing?: AdminBillingOverview };
    if (res.ok && json.ok && json.billing) {
      setBilling(json.billing);
      router.refresh();
    }
  }

  function openAdjustModal(w: AdminWalletRow) {
    setAdjustTarget(w);
    setCreditsDelta(10);
    setNextTier("");
    setExpiresDays("");
    setReason("");
  }

  async function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/billing/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: adjustTarget.user_id,
          creditsDelta: Number(creditsDelta) || 0,
          description: reason.trim(),
          tier: nextTier ? nextTier : null,
          expiresInDays: expiresDays ? Number(expiresDays) : null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        balance?: number;
        message?: string;
      };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not adjust wallet." });
        return;
      }
      const targetName = adjustTarget.full_name;
      setAdjustTarget(null);
      await refreshBilling();
      setToast({
        tone: "ok",
        text: `Adjusted wallet for "${targetName}" — new balance: ${json.balance} credits.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResetCooldown(contactId: string, factoryCode: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/contacts/${contactId}/reset-cooldown`, {
        method: "POST",
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Failed to reset cooldown." });
        return;
      }
      await refreshBilling();
      setToast({ tone: "ok", text: `Reset 30-day anti-spam cooldown for ${factoryCode}.` });
    } finally {
      setBusy(false);
    }
  }

  const filteredWallets = React.useMemo(() => {
    return billing.wallets.filter((w) => {
      if (walletRole !== "all" && w.role !== walletRole) return false;
      if (walletQuery.trim()) {
        const q = walletQuery.toLowerCase();
        const hay = [w.full_name, w.email ?? "", w.company_name ?? "", w.subscription_tier]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [billing.wallets, walletRole, walletQuery]);

  const filteredTransactions = React.useMemo(() => {
    return billing.transactions.filter((t) => {
      if (txGateway !== "all" && t.gateway !== txGateway) return false;
      if (txCurrency !== "all" && t.currency !== txCurrency) return false;
      return true;
    });
  }, [billing.transactions, txGateway, txCurrency]);

  function handleExportTransactionsCsv() {
    downloadCsv(
      `utpadonindex-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Date", "User", "Role", "Gateway", "Reference", "Currency", "Amount", "Credits Delta", "Description"],
      filteredTransactions.map((t) => [
        t.created_at,
        t.user_name,
        t.user_role,
        t.gateway,
        t.reference_id ?? "",
        t.currency,
        t.amount,
        t.credits_delta,
        t.description,
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950 flex items-center gap-2.5">
            <CreditCard className="h-6 w-6 text-emerald-700" aria-hidden="true" />
            Billing, Credits &amp; Unlock Monitor
          </h1>
          <p className="text-sm text-slate-600">
            Dual-currency revenue ledger (SSLCommerz BDT + Paddle USD), manual credit grants/refunds, and anti-spam unlock tracking.
          </p>
        </div>
      </div>

      {toast && (
        <div
          role={toast.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.tone === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                BDT Revenue (SSLCommerz)
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
                {formatBDT(billing.summary.revenueBdt)}
              </div>
            </div>
            <TrendingUp className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                USD Revenue (Paddle + Audits)
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
                {formatUSD(billing.summary.revenueUsd)}
              </div>
              <div className="text-[11px] text-slate-500">
                Inspections: {formatUSD(billing.summary.inspectionsRevenueUsd)}
              </div>
            </div>
            <Sparkles className="h-5 w-5 text-sky-700 shrink-0" aria-hidden="true" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Credits Issued / Consumed
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
                {billing.summary.creditsIssued} / {billing.summary.creditsConsumed}
              </div>
            </div>
            <Coins className="h-5 w-5 text-amber-600 shrink-0" aria-hidden="true" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Pro Plans / Cooldowns
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
                {billing.summary.activeProSubscriptions} Pro
              </div>
              <div className="text-[11px] text-slate-500">
                {billing.summary.totalUnlocks} unlocks • {billing.summary.cooldownCappedCount} capped
              </div>
            </div>
            <Lock className="h-5 w-5 text-violet-700 shrink-0" aria-hidden="true" />
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Billing console sections" className="flex flex-wrap gap-1 border-b border-[#dde5e1]">
        {(
          [
            { id: "wallets", label: `Wallets & Plans (${billing.wallets.length})` },
            { id: "transactions", label: `Transaction Ledger (${billing.transactions.length})` },
            { id: "unlocks", label: `Unlocks & Cooldowns (${billing.unlocks.length})` },
          ] as Array<{ id: BillingTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? "border-emerald-700 text-emerald-800"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Wallets Tab */}
      {tab === "wallets" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={walletQuery}
                onChange={(e) => setWalletQuery(e.target.value)}
                placeholder="Search user, company, or tier..."
                aria-label="Search wallets"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "vendor", "buyer", "agent", "admin"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setWalletRole(r)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                    walletRole === r
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <Card>
            <div tabIndex={0} role="region" aria-labelledby="wallets-caption" className="uix-table-region">
              <table className="uix-table-stack text-left text-sm">
                <caption id="wallets-caption" className="visually-hidden">
                  User credit wallets and subscription tiers
                </caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Account</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Track</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Credits</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Plan Tier</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {filteredWallets.map((w) => (
                    <tr key={w.user_id} className="hover:bg-slate-50/70">
                      <th className="px-4 py-3 font-semibold text-slate-900">
                        <div>{w.full_name}</div>
                        <div className="text-xs font-normal text-slate-500">
                          {w.email || w.company_name || w.user_id}
                        </div>
                      </th>
                      <td data-label="Track" className="px-4 py-3">
                        <Badge tone="slate">{w.role}</Badge>
                      </td>
                      <td data-label="Credits" className="px-4 py-3 font-extrabold text-emerald-800 tabular-nums">
                        {w.balance}
                      </td>
                      <td data-label="Plan Tier" className="px-4 py-3 text-xs">
                        <Badge tone={w.subscription_tier === "free" ? "slate" : "emerald"}>
                          {w.subscription_tier}
                        </Badge>
                        {w.subscription_expires_at && (
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            Exp {formatDhakaDate(w.subscription_expires_at)}
                          </span>
                        )}
                      </td>
                      <td data-label="Action" className="px-4 py-3">
                        {canAdjust ? (
                          <Button size="sm" variant="outline" onClick={() => openAdjustModal(w)}>
                            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                            Adjust Credits / Plan
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Transaction Ledger Tab */}
      {tab === "transactions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter transactions by gateway"
                value={txGateway}
                onChange={(e) => setTxGateway(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">All Gateways</option>
                <option value="sslcommerz">SSLCommerz</option>
                <option value="paddle">Paddle</option>
                <option value="system_grant">Admin Grant</option>
                <option value="system_unlock">Contact Unlock</option>
              </select>
              <select
                aria-label="Filter transactions by currency"
                value={txCurrency}
                onChange={(e) => setTxCurrency(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="all">All Currencies</option>
                <option value="BDT">BDT</option>
                <option value="USD">USD</option>
                <option value="CREDITS">CREDITS</option>
              </select>
            </div>
            <Button variant="outline" size="sm" onClick={handleExportTransactionsCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Ledger CSV
            </Button>
          </div>

          <Card>
            <div tabIndex={0} role="region" aria-labelledby="tx-caption" className="uix-table-region">
              <table className="uix-table-stack text-left text-sm">
                <caption id="tx-caption" className="visually-hidden">
                  Credit and payment transaction ledger
                </caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Date</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">User</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Gateway</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Amount</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Credits Δ</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {filteredTransactions.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 text-xs">
                      <td data-label="Date" className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {formatDhakaDateTime(t.created_at)}
                      </td>
                      <th className="px-4 py-3 font-semibold text-slate-900">
                        {t.user_name}
                      </th>
                      <td data-label="Gateway" className="px-4 py-3">
                        <Badge tone={t.gateway === "system_grant" ? "violet" : t.gateway === "system_unlock" ? "slate" : "blue"}>
                          {t.gateway}
                        </Badge>
                      </td>
                      <td data-label="Amount" className="px-4 py-3 font-mono font-bold tabular-nums">
                        {t.currency === "BDT"
                          ? formatBDT(t.amount)
                          : t.currency === "USD"
                          ? formatUSD(t.amount)
                          : "—"}
                      </td>
                      <td data-label="Credits" className="px-4 py-3 font-mono font-bold tabular-nums">
                        <span className={t.credits_delta >= 0 ? "text-emerald-700" : "text-rose-700"}>
                          {t.credits_delta > 0 ? `+${t.credits_delta}` : t.credits_delta}
                        </span>
                      </td>
                      <td data-label="Description" className="px-4 py-3 text-slate-700">
                        {t.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Unlocks & Cooldowns Tab */}
      {tab === "unlocks" && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Lock className="h-4.5 w-4.5 text-amber-600" aria-hidden="true" />
                Procurement Contact Cooldown Watch (Cap: {billing.spamCap30d} unlocks / 30d)
              </h2>
            </CardHeader>
            <CardContent className="space-y-2">
              {billing.cooldownContacts.length === 0 ? (
                <p className="text-sm text-slate-500">No procurement contacts have recorded unlocks yet.</p>
              ) : (
                billing.cooldownContacts.map((c) => {
                  const capped = c.unlock_count_30d >= billing.spamCap30d;
                  return (
                    <div
                      key={c.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                        capped ? "border-amber-300 bg-amber-50/70" : "border-[#edf2ef] bg-[#f9fbfa]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-emerald-800">{c.factory_code}</span>
                          <span className="font-bold text-slate-900">{c.factory_name}</span>
                          {capped && <Badge tone="rose">Cooldown Capped</Badge>}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          {c.full_name} {c.designation ? `(${c.designation})` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-800 tabular-nums">
                          {c.unlock_count_30d} / {billing.spamCap30d}
                        </span>
                        {canResetCooldown && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleResetCooldown(c.id, c.factory_code)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reset Cooldown
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-base font-bold text-slate-900">Recent Contact Unlocks</h2>
            </CardHeader>
            <div tabIndex={0} role="region" aria-labelledby="unlocks-caption" className="uix-table-region">
              <table className="uix-table-stack text-left text-sm">
                <caption id="unlocks-caption" className="visually-hidden">
                  Contact unlock audit records
                </caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Unlocked By</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Factory</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Contact</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Track</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef] text-xs">
                  {billing.unlocks.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <th className="px-4 py-3 font-semibold text-slate-900">
                        {u.user_name} <span className="font-normal text-slate-500">({u.user_role})</span>
                      </th>
                      <td data-label="Factory" className="px-4 py-3">
                        <span className="font-mono font-bold text-emerald-800">{u.factory_code}</span>{" "}
                        {u.factory_name}
                      </td>
                      <td data-label="Contact" className="px-4 py-3">
                        {u.full_name} • {u.phone_e164}
                      </td>
                      <td data-label="Track" className="px-4 py-3">
                        <Badge tone={u.purpose === "commercial_export" ? "emerald" : "blue"}>
                          {u.purpose}
                        </Badge>
                      </td>
                      <td data-label="When" className="px-4 py-3 text-slate-500">
                        {formatDhakaDateTime(u.unlocked_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Adjust Wallet Modal */}
      <ModalDialog
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={adjustTarget ? `Adjust Wallet — ${adjustTarget.full_name}` : "Adjust Wallet"}
        description="Manually grant/deduct credits or override the subscription tier. Logged immutably in the admin audit trail."
      >
        {adjustTarget && (
          <form onSubmit={handleSaveAdjust} className="space-y-4">
            <div className="rounded-xl border border-[#dde5e1] bg-[#f8fbfa] px-3.5 py-2.5 text-xs flex justify-between">
              <span>Current balance: <strong className="tabular-nums">{adjustTarget.balance} credits</strong></span>
              <span>Plan: <strong>{adjustTarget.subscription_tier}</strong></span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-credits" className="block text-xs font-bold text-slate-700 mb-1">
                  Credits Delta (+ grant / - deduct)
                </label>
                <input
                  id="adj-credits"
                  type="number"
                  min={-10000}
                  max={10000}
                  value={creditsDelta}
                  onChange={(e) => setCreditsDelta(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="adj-tier" className="block text-xs font-bold text-slate-700 mb-1">
                  Override Plan Tier (optional)
                </label>
                <select
                  id="adj-tier"
                  value={nextTier}
                  onChange={(e) => setNextTier(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Keep current ({adjustTarget.subscription_tier})</option>
                  <option value="free">free</option>
                  <option value="vendor_pro_bdt">vendor_pro_bdt</option>
                  <option value="buyer_pro_usd">buyer_pro_usd</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="adj-exp" className="block text-xs font-bold text-slate-700 mb-1">
                Subscription Duration Days (optional)
              </label>
              <input
                id="adj-exp"
                type="number"
                min={1}
                max={365}
                value={expiresDays}
                onChange={(e) => setExpiresDays(e.target.value)}
                placeholder="e.g., 30"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="adj-reason" className="block text-xs font-bold text-slate-700 mb-1">
                Reason / Audit Note <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="adj-reason"
                rows={2}
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Enterprise pilot grant or refund for bounced contact"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAdjustTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Applying..." : "Apply Adjustment"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
