"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardCheck,
  Factory,
  Tags,
  Shield,
  Banknote,
  Users,
  Video,
  CreditCard,
  Settings,
  Menu,
  X,
  LogOut,
  Smartphone,
  Building2,
  Globe2,
  ExternalLink,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { hasAnyPermission, hasPermission } from "@/lib/rbac";
import type {
  AdminNavCounts,
  PermissionKey,
  Profile,
  SessionAuthz,
} from "@/types/domain";

interface SidebarItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  permission?: PermissionKey;
  anyPermissions?: PermissionKey[];
  badgeCount?: number;
  badgeTone?: "amber" | "rose" | "emerald" | "blue";
}

interface SidebarGroup {
  id: string;
  heading: string;
  items: SidebarItem[];
}

export function AdminShellClient({
  user,
  authz,
  navCounts,
  children,
}: {
  user: Profile;
  authz: SessionAuthz;
  navCounts: AdminNavCounts;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const highestRole = authz.roles[0] ?? null;

  const groups: SidebarGroup[] = [
    {
      id: "operations",
      heading: "Command & Operations",
      items: [
        {
          href: "/admin",
          label: "Overview",
          icon: LayoutDashboard,
          exact: true,
          permission: "admin.access",
        },
        {
          href: "/admin/audits",
          label: "Audit Queue",
          icon: ClipboardCheck,
          permission: "audits.view",
          badgeCount: navCounts.pendingAudits,
          badgeTone: "amber",
        },
        {
          href: "/admin/factories",
          label: "Master Registry",
          icon: Factory,
          permission: "factories.view",
          badgeCount: navCounts.overdueRefreshes,
          badgeTone: "rose",
        },
        {
          href: "/admin/inspections",
          label: "Live Inspections",
          icon: Video,
          permission: "inspections.view",
          badgeCount: navCounts.openInspections,
          badgeTone: "blue",
        },
        {
          href: "/admin/taxonomies",
          label: "Taxonomies",
          icon: Tags,
          permission: "taxonomies.manage",
          badgeCount: navCounts.pendingTaxonomies,
          badgeTone: "amber",
        },
      ],
    },
    {
      id: "access-finance",
      heading: "Access & Finance",
      items: [
        {
          href: "/admin/users",
          label: "Users & Agents",
          icon: Users,
          permission: "users.view",
        },
        {
          href: "/admin/roles",
          label: "Roles & Permissions",
          icon: Shield,
          permission: "admin.access",
        },
        {
          href: "/admin/payouts",
          label: "Agent Payouts",
          icon: Banknote,
          permission: "payouts.view",
          badgeCount: navCounts.pendingPhoneCalls,
          badgeTone: "amber",
        },
        {
          href: "/admin/billing",
          label: "Billing & Credits",
          icon: CreditCard,
          permission: "billing.view",
        },
      ],
    },
    {
      id: "system",
      heading: "System",
      items: [
        {
          href: "/admin/settings",
          label: "Settings & Audit Log",
          icon: Settings,
          anyPermissions: ["settings.manage", "audit_logs.view"],
        },
      ],
    },
  ];

  const visibleGroups = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (item.permission) return hasPermission(authz, item.permission);
        if (item.anyPermissions) return hasAnyPermission(authz, item.anyPermissions);
        return true;
      }),
    }))
    .filter((g) => g.items.length > 0);

  const canPreview = hasPermission(authz, "portal.preview");

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function isItemActive(item: SidebarItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  }

  function renderSidebarContent(onNavigate?: () => void) {
    return (
      <div className="flex h-full flex-col bg-white">
        {/* Brand */}
        <div className="border-b border-[#edf2ef] px-4 py-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo href="/admin" subtitle="Super Admin Console" />
            {onNavigate && (
              <button
                type="button"
                onClick={onNavigate}
                aria-label="Close navigation menu"
                className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {highestRole && (
            <div className="flex items-center gap-2 rounded-lg border border-[#dde5e1] bg-[#f8fbfa] px-2.5 py-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: highestRole.color }}
                aria-hidden="true"
              />
              <span className="text-xs font-bold text-slate-900 truncate">{highestRole.name}</span>
              <span className="ml-auto font-mono text-[10px] font-bold text-slate-500">
                #{highestRole.position}
              </span>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {visibleGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const active = isItemActive(item);
                const Icon = item.icon;
                const badgeClass =
                  item.badgeTone === "rose"
                    ? "bg-rose-100 text-rose-800 border-rose-200"
                    : item.badgeTone === "blue"
                    ? "bg-sky-100 text-sky-900 border-sky-200"
                    : item.badgeTone === "emerald"
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : "bg-amber-100 text-amber-900 border-amber-200";
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                    className="uix-nav-link flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                  >
                    <Icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                    <span className="truncate flex-1">{item.label}</span>
                    {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${badgeClass}`}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {canPreview && (
            <div className="space-y-1 pt-2 border-t border-[#edf2ef]">
              <div className="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Portal Preview
              </div>
              {[
                { href: "/agent/intake", label: "Field Agent PWA", icon: Smartphone },
                { href: "/vendor/search", label: "B2B Vendor Portal", icon: Building2 },
                { href: "/buyer/discover", label: "Global Buyer Portal", icon: Globe2 },
              ].map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={onNavigate}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                >
                  <link.icon className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  <span className="truncate flex-1">{link.label}</span>
                  <ExternalLink className="h-3 w-3 opacity-45 shrink-0" aria-hidden="true" />
                </Link>
              ))}
            </div>
          )}
        </nav>

        {/* User Footer */}
        <div className="border-t border-[#edf2ef] p-3 space-y-2.5">
          <div className="rounded-xl bg-[#f8fbfa] border border-[#edf2ef] px-3 py-2.5">
            <div className="text-xs font-bold text-slate-900 truncate">{user.full_name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {user.email || user.company_name || "Admin Staff"}
            </div>
            {authz.roles.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {authz.roles.slice(0, 3).map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: r.color }}
                      aria-hidden="true"
                    />
                    {r.name}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8f7] lg:flex">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-[#dde5e1] lg:sticky lg:top-0 lg:h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#dde5e1] bg-white/95 backdrop-blur-md px-4 py-3 lg:hidden">
        <BrandLogo href="/admin" subtitle="Super Admin" />
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-label="Open admin navigation menu"
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] cursor-pointer"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-[#dde5e1] shadow-2xl">
            {renderSidebarContent(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
