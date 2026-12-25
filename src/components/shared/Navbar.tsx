"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, LogOut } from "lucide-react";
import { BrandLogo, CreditBadge } from "./CreditBadge";
import type { Profile } from "@/types/domain";

export interface NavLinkItem {
  href: string;
  label: string;
}

export function PortalNavbar({
  subtitle,
  homeHref,
  links,
  user,
  creditBalance,
  billingHref,
}: {
  subtitle: string;
  homeHref: string;
  links: NavLinkItem[];
  user: Profile;
  creditBalance?: number;
  billingHref?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = React.useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#dde5e1] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4 min-w-0">
          <BrandLogo href={homeHref} subtitle={subtitle} />
          <nav aria-label="Portal navigation" className="hidden lg:flex items-center gap-0.5 min-w-0">
            {links.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className="uix-nav-link rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {typeof creditBalance === "number" && (
            <CreditBadge balance={creditBalance} href={billingHref} />
          )}
          <div className="hidden xl:flex flex-col items-end leading-tight max-w-[160px]">
            <span className="text-xs font-bold text-slate-900 truncate max-w-full">{user.full_name}</span>
            <span className="text-[11px] text-slate-500 capitalize truncate max-w-full">
              {user.agent_code || user.company_name || user.role}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="hidden sm:inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="mobile-portal-nav"
            aria-label="Toggle navigation menu"
            className="inline-flex lg:hidden items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="mobile-portal-nav"
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#edf2ef] bg-white px-4 py-3 space-y-1"
        >
          {links.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className="uix-nav-link block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign out ({user.role})
          </button>
        </nav>
      )}
    </header>
  );
}
