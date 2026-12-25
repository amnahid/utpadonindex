"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FlaskConical } from "lucide-react";
import type { UserRole } from "@/types/domain";

const ROLE_OPTIONS: Array<{ role: UserRole; label: string; dest: string }> = [
  { role: "agent", label: "Field Agent", dest: "/agent/intake" },
  { role: "admin", label: "Admin Audit", dest: "/admin/audits" },
  { role: "vendor", label: "B2B Vendor (BDT)", dest: "/vendor/search" },
  { role: "buyer", label: "Global Buyer (USD)", dest: "/buyer/discover" },
];

export function DemoBanner({ currentRole, isDemoMode }: { currentRole: UserRole; isDemoMode: boolean }) {
  const router = useRouter();
  const [switching, setSwitching] = React.useState<UserRole | null>(null);

  if (!isDemoMode) return null;

  async function switchRole(role: UserRole, dest: string) {
    setSwitching(role);
    await fetch("/api/auth/demo-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    router.push(dest);
    router.refresh();
    setSwitching(null);
  }

  return (
    <div className="bg-emerald-950 text-emerald-50 border-b border-emerald-800/80">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-xs sm:px-6">
        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-200">
          <FlaskConical className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Interactive Demo Mode</span>
          <span className="hidden md:inline text-emerald-400/80">
            • Switch portals instantly (no external keys required)
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {ROLE_OPTIONS.map((opt) => (
            <button
              key={opt.role}
              type="button"
              disabled={switching !== null}
              onClick={() => switchRole(opt.role, opt.dest)}
              className={`rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer ${
                currentRole === opt.role
                  ? "bg-emerald-500 text-emerald-950"
                  : "bg-emerald-900/70 text-emerald-100 hover:bg-emerald-800"
              }`}
            >
              {switching === opt.role ? "…" : opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
