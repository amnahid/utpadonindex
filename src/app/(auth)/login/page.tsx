"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, FlaskConical, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import type { UserRole } from "@/types/domain";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const switchHint = searchParams.get("switch");

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function handleDemoLogin(role: UserRole) {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const json = (await res.json()) as { ok?: boolean; redirectTo?: string; message?: string };
    if (!res.ok || !json.ok) {
      setError(json.message || "Demo sign-in is disabled in this environment.");
      setLoading(false);
      return;
    }
    const target = nextPath && nextPath.startsWith("/") ? nextPath : json.redirectTo || "/";
    router.push(target);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Map known emails to demo mode seamlessly when Supabase isn't connected
    const lower = email.toLowerCase();
    const inferredRole: UserRole = lower.includes("admin")
      ? "admin"
      : lower.includes("agent")
      ? "agent"
      : lower.includes("buyer") || lower.includes("nordic")
      ? "buyer"
      : "vendor";

    const res = await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: inferredRole }),
    });

    if (res.ok) {
      const json = (await res.json()) as { redirectTo?: string };
      router.push(nextPath || json.redirectTo || "/vendor/search");
      router.refresh();
    } else {
      setError("Connect Supabase Auth keys in .env.local for live email/password authentication.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[#f6f8f7]">
      <div className="mb-6">
        <BrandLogo href="/" subtitle="Ground-Truth Verification" />
      </div>

      <Card className="w-full max-w-md">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-950">Sign in to UtpadonIndex</h1>
            <p className="mt-1 text-sm text-slate-600">
              Access your role-scoped portal or jump straight into Demo Mode.
            </p>
          </div>

          {switchHint && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              That portal requires the <strong>{switchHint}</strong> role. Select it below to switch.
            </div>
          )}

          {/* 1-Click Demo Mode Role Selector */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <FlaskConical className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Instant Demo Mode (no password needed)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { role: "agent", label: "Field Agent PWA" },
                  { role: "admin", label: "Admin Audit" },
                  { role: "vendor", label: "B2B Vendor (BDT)" },
                  { role: "buyer", label: "Global Buyer (USD)" },
                ] as Array<{ role: UserRole; label: string }>
              ).map((item) => (
                <button
                  key={item.role}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(item.role)}
                  className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Work email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-12 text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          <p className="text-center text-xs text-slate-600">
            New to UtpadonIndex?{" "}
            <Link href="/register" className="font-bold text-emerald-700 hover:underline">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#f6f8f7]" />}>
      <LoginFormInner />
    </React.Suspense>
  );
}
