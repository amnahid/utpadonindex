"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import type { UserRole } from "@/types/domain";

export default function RegisterPage() {
  const router = useRouter();
  const [role, setRole] = React.useState<UserRole>("buyer");
  const [fullName, setFullName] = React.useState("");
  const [company, setCompany] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      const json = (await res.json()) as { redirectTo?: string };
      router.push(json.redirectTo || "/");
      router.refresh();
    } else {
      router.push("/login");
    }
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[#f6f8f7]">
      <div className="mb-6">
        <BrandLogo href="/" subtitle="Create Account" />
      </div>

      <Card className="w-full max-w-md">
        <CardContent className="p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-950">Onboard to UtpadonIndex</h1>
            <p className="mt-1 text-sm text-slate-600">
              Choose your market track to access verified Bangladeshi factories.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-slate-800">Select your track</legend>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    { value: "buyer", label: "Global Sourcing Buyer (USD)", desc: "AI RFQ Matcher & export contacts" },
                    { value: "vendor", label: "Local B2B Vendor (BDT)", desc: "Machinery, solar & raw material leads" },
                    { value: "agent", label: "Field Verification Agent", desc: "Mobile PWA • ৳250 per approved visit" },
                  ] as Array<{ value: UserRole; label: string; desc: string }>
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                      role === opt.value
                        ? "border-emerald-600 bg-emerald-50/70"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={opt.value}
                      checked={role === opt.value}
                      onChange={() => setRole(opt.value)}
                      className="mt-1 accent-emerald-700"
                    />
                    <span>
                      <span className="block text-sm font-bold text-slate-900">{opt.label}</span>
                      <span className="block text-xs text-slate-600">{opt.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="reg-name" className="block text-sm font-semibold text-slate-800 mb-1">
                Full name
              </label>
              <input
                id="reg-name"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div>
              <label htmlFor="reg-company" className="block text-sm font-semibold text-slate-800 mb-1">
                Company / Organization
              </label>
              <input
                id="reg-company"
                required
                autoComplete="organization"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-800 mb-1">
                Work email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-semibold text-slate-800 mb-1">
                Password (min. 8 characters)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Creating account..." : "Create Account & Enter Portal"}
            </Button>
          </form>

          <p className="text-center text-xs text-slate-600">
            Already have an account?{" "}
            <Link href="/login" className="font-bold text-emerald-700 hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
