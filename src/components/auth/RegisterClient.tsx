"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, MailCheck } from "lucide-react";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";

type SignupRole = "buyer" | "vendor" | "agent";

export function RegisterClient({ supabaseConfigured }: { supabaseConfigured: boolean }) {
  const router = useRouter();
  const [role, setRole] = React.useState<SignupRole>("buyer");
  const [fullName, setFullName] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        needsEmailConfirmation?: boolean;
        redirectTo?: string;
        message?: string;
      };

      if (!res.ok || !json.ok) {
        setError(json.message || "Could not create your account.");
        setLoading(false);
        return;
      }

      if (json.needsEmailConfirmation) {
        setConfirmationEmail(email.trim());
        setLoading(false);
        return;
      }

      router.push(json.redirectTo || "/");
      router.refresh();
    } catch {
      setError("Network error while creating account. Please try again.");
      setLoading(false);
    }
  }

  if (confirmationEmail) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[#f6f8f7]">
        <div className="mb-6">
          <BrandLogo href="/" subtitle="Verify Your Email" />
        </div>
        <Card className="w-full max-w-md">
          <CardContent className="p-6 sm:p-8 text-center space-y-4">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-950">Check your inbox</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              We sent a confirmation link to{" "}
              <strong className="text-slate-900">{confirmationEmail}</strong>. Click it to activate your{" "}
              <strong className="capitalize text-emerald-800">{role}</strong> account and enter your portal.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Return to Sign in
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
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
              Create your account to access verified Bangladeshi manufacturing data.
            </p>
          </div>

          {!supabaseConfigured && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
              <span>
                Connect Supabase keys in <code className="font-mono font-semibold">.env.local</code> before registering new accounts.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-slate-800">Select your track</legend>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    { value: "buyer", label: "Global Sourcing Buyer (USD)", desc: "AI RFQ Matcher & export contacts" },
                    { value: "vendor", label: "Local B2B Vendor (BDT)", desc: "Machinery, solar & raw material leads" },
                    { value: "agent", label: "Field Verification Agent", desc: "Mobile PWA • ৳250 per approved visit" },
                  ] as Array<{ value: SignupRole; label: string; desc: string }>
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
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-slate-900">{opt.label}</span>
                      <span className="block text-xs text-slate-600">{opt.desc}</span>
                    </span>
                    {role === opt.value && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="reg-name" className="block text-sm font-semibold text-slate-800 mb-1">
                Full name <span className="text-rose-600">*</span>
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
                Company / Organization <span className="text-rose-600">*</span>
              </label>
              <input
                id="reg-company"
                required
                autoComplete="organization"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div>
              <label htmlFor="reg-phone" className="block text-sm font-semibold text-slate-800 mb-1">
                Phone / WhatsApp <span className="text-xs font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="reg-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+8801XXXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-800 mb-1">
                Work email <span className="text-rose-600">*</span>
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-semibold text-slate-800 mb-1">
                Password (min. 8 characters) <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2 pr-12"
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
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Creating account..." : "Create Account"}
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
