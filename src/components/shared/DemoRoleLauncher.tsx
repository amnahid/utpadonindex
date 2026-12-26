"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Smartphone, ClipboardCheck, Building2, Globe2, ArrowRight } from "lucide-react";
import type { UserRole } from "@/types/domain";

const PORTALS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
  dest: string;
  icon: typeof Smartphone;
  style: string;
}> = [
  {
    role: "buyer",
    title: "Global Buyer Portal",
    subtitle: "USD • AI RFQ Matcher",
    dest: "/buyer/discover",
    icon: Globe2,
    style: "bg-emerald-700 text-white hover:bg-emerald-800 border-emerald-700",
  },
  {
    role: "vendor",
    title: "B2B Vendor Portal",
    subtitle: "BDT • Buying Signals",
    dest: "/vendor/search",
    icon: Building2,
    style: "bg-white text-slate-900 hover:bg-emerald-50 border-emerald-300",
  },
  {
    role: "admin",
    title: "Super Admin Console",
    subtitle: "Overview, RBAC & Payouts",
    dest: "/admin",
    icon: ClipboardCheck,
    style: "bg-white text-slate-900 hover:bg-slate-50 border-slate-300",
  },
  {
    role: "agent",
    title: "Field Agent PWA",
    subtitle: "Offline GPS Intake",
    dest: "/agent/intake",
    icon: Smartphone,
    style: "bg-white text-slate-900 hover:bg-slate-50 border-slate-300",
  },
];

export function DemoRoleLauncher() {
  const router = useRouter();
  const [loadingRole, setLoadingRole] = React.useState<UserRole | null>(null);

  async function launch(role: UserRole, dest: string) {
    setLoadingRole(role);
    const res = await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      router.push(dest);
      router.refresh();
    } else {
      router.push(`/login?next=${encodeURIComponent(dest)}`);
    }
    setLoadingRole(null);
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {PORTALS.map((p) => (
        <button
          key={p.role}
          type="button"
          onClick={() => launch(p.role, p.dest)}
          disabled={loadingRole !== null}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left shadow-xs transition-all cursor-pointer disabled:opacity-60 ${p.style}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <p.icon className="h-5 w-5 shrink-0 opacity-90" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {loadingRole === p.role ? "Opening..." : p.title}
              </div>
              <div className="text-[11px] opacity-80 truncate">{p.subtitle}</div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
