"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Wifi,
  WifiOff,
  Home,
  ClipboardPlus,
  ClipboardList,
  Radar,
  Video,
  CloudUpload,
  Wallet,
  UserCheck,
  LogOut,
  ShieldCheck,
  Clock,
  RefreshCw,
} from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import { isAutoSyncEnabled, syncDraftVisit, validateDraftForSync } from "@/lib/pwa/sync";
import type { AgentNavCounts, Profile } from "@/types/domain";

function useDhakaClock() {
  const [time, setTime] = React.useState<string>("");

  React.useEffect(() => {
    const format = () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Dhaka",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
        .format(new Date())
        .toUpperCase();
    setTime(format());
    const id = setInterval(() => setTime(format()), 30000);
    return () => clearInterval(id);
  }, []);

  return time;
}

export function AgentShellClient({
  user,
  navCounts,
  children,
}: {
  user: Profile;
  navCounts: AgentNavCounts;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [online, setOnline] = React.useState(true);
  const [autoSyncToast, setAutoSyncToast] = React.useState<string | null>(null);
  const [autoSyncing, setAutoSyncing] = React.useState(false);
  const dhakaTime = useDhakaClock();

  const runAutoSync = React.useCallback(async () => {
    if (!navigator.onLine || !isAutoSyncEnabled()) return;
    try {
      const db = getFieldDB();
      const queued = await db.draftVisits.where("status").equals("queued").toArray();
      const eligible = queued.filter((q) => validateDraftForSync(q).valid);
      if (eligible.length === 0) return;

      setAutoSyncing(true);
      let syncedCount = 0;
      for (const item of eligible) {
        const res = await syncDraftVisit(item);
        if (res.ok) syncedCount++;
      }
      if (syncedCount > 0) {
        setAutoSyncToast(
          `Back online — auto-synced ${syncedCount} queued visit${syncedCount > 1 ? "s" : ""}.`
        );
        router.refresh();
        setTimeout(() => setAutoSyncToast(null), 6000);
      }
    } catch {
      // Ignore IndexedDB unavailable
    } finally {
      setAutoSyncing(false);
    }
  }, [router]);

  React.useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => {
      setOnline(true);
      void runAutoSync();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [runAutoSync]);

  const pendingCount =
    useLiveQuery(async () => {
      try {
        const db = getFieldDB();
        return await db.draftVisits.where("status").anyOf("draft", "queued", "failed").count();
      } catch {
        return 0;
      }
    }, []) ?? 0;

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const desktopTabs = [
    { href: "/agent", label: "Home", icon: Home, exact: true },
    { href: "/agent/intake", label: "Intake", icon: ClipboardPlus },
    {
      href: "/agent/submissions",
      label: "Visits",
      icon: ClipboardList,
      badge: navCounts.actionNeededSubmissions,
    },
    { href: "/agent/radar", label: "Radar", icon: Radar },
    {
      href: "/agent/inspections",
      label: "Inspections",
      icon: Video,
      badge: navCounts.openInspections,
    },
    { href: "/agent/queue", label: "Queue", icon: CloudUpload, badge: pendingCount },
    {
      href: "/agent/earnings",
      label: "Earnings",
      icon: Wallet,
      badge: navCounts.heldPayouts,
    },
    { href: "/agent/profile", label: "ID & Payout", icon: UserCheck },
  ];

  const mobileTabs = [
    { href: "/agent", label: "Home", icon: Home, exact: true },
    { href: "/agent/intake", label: "Intake", icon: ClipboardPlus },
    {
      href: "/agent/inspections",
      label: "Audits",
      icon: Video,
      badge: navCounts.openInspections,
    },
    {
      href: "/agent/submissions",
      label: "Visits",
      icon: ClipboardList,
      badge: navCounts.actionNeededSubmissions,
    },
    { href: "/agent/earnings", label: "Earnings", icon: Wallet, badge: navCounts.heldPayouts },
  ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-screen flex flex-col bg-[#f2f5f3] pb-24 lg:pb-10">
      {/* Obsidian-Emerald Field Telemetry Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/60 bg-[#061a14] text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/agent" className="flex items-center gap-2 min-w-0 group shrink-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35 group-hover:bg-emerald-500/25 transition-colors">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-tight text-white truncate">
                    UtpadonIndex
                  </span>
                  <span className="hidden xl:inline-flex items-center rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                    Field PWA
                  </span>
                </div>
                <div className="text-[11px] font-mono text-emerald-300/85 truncate">
                  {user.agent_code || "UIX-AGT-04"}
                  <span className="hidden sm:inline"> • {user.full_name}</span>
                </div>
              </div>
            </Link>

            {/* Desktop Primary Navigation */}
            <nav aria-label="Agent navigation" className="hidden lg:flex items-center gap-0.5">
              {desktopTabs.map((t) => {
                const active = isActive(t.href, t.exact);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                      active
                        ? "bg-emerald-500 text-emerald-950 shadow-xs"
                        : "text-emerald-100/85 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <t.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.label}</span>
                    {typeof t.badge === "number" && t.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                          active ? "bg-emerald-950 text-emerald-200" : "bg-amber-400 text-slate-950"
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Utility & Live Telemetry Pills */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Mobile/Tablet Quick Icons for Radar, Queue, Profile */}
            <div className="flex lg:hidden items-center gap-1">
              <Link
                href="/agent/radar"
                title="Nearby Radar"
                aria-label="Nearby Radar"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  pathname.startsWith("/agent/radar")
                    ? "border-emerald-400 bg-emerald-500 text-emerald-950"
                    : "border-white/10 bg-white/5 text-emerald-100 hover:bg-white/15"
                }`}
              >
                <Radar className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/agent/queue"
                title="Offline Sync Queue"
                aria-label="Offline Sync Queue"
                className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  pathname.startsWith("/agent/queue")
                    ? "border-emerald-400 bg-emerald-500 text-emerald-950"
                    : "border-white/10 bg-white/5 text-emerald-100 hover:bg-white/15"
                }`}
              >
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                {pendingCount > 0 && (
                  <span className="absolute -top-1 -right-1 rounded-full bg-amber-400 px-1 text-[9px] font-extrabold leading-tight text-slate-950">
                    {pendingCount}
                  </span>
                )}
              </Link>
              <Link
                href="/agent/profile"
                title="Digital Gate ID & Payout"
                aria-label="Digital Gate ID & Payout"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  pathname.startsWith("/agent/profile")
                    ? "border-emerald-400 bg-emerald-500 text-emerald-950"
                    : "border-white/10 bg-white/5 text-emerald-100 hover:bg-white/15"
                }`}
              >
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {dhakaTime && (
              <span className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-emerald-100/90 whitespace-nowrap">
                <Clock className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                <span>{dhakaTime} BST</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                online
                  ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/35"
                  : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
              }`}
            >
              {autoSyncing ? (
                <RefreshCw className="h-3 w-3 animate-spin text-emerald-300" aria-hidden="true" />
              ) : online ? (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{online ? "Online" : "Offline"}</span>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-100 hover:bg-white/15 hover:text-white cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {!online && (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-950"
        >
          Offline Mode Active — visits &amp; watermarked JPEG evidence are stored locally in IndexedDB until signal returns.
        </div>
      )}

      {autoSyncToast && (
        <div
          role="status"
          className="border-b border-emerald-300 bg-emerald-50 px-4 py-2 text-center text-xs font-semibold text-emerald-900"
        >
          {autoSyncToast}
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        {children}
      </main>

      {/* Mobile Bottom Navigation (5 thumb-friendly items) */}
      <nav
        aria-label="Mobile field navigation"
        className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[#d6dfda] bg-white/95 backdrop-blur-md grid grid-cols-5 shadow-[0_-2px_10px_rgba(6,26,20,0.06)]"
      >
        {mobileTabs.map((t) => {
          const active = isActive(t.href, t.exact);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-bold transition-colors ${
                active
                  ? "text-emerald-800 bg-emerald-50/80 shadow-[inset_0_2px_0_#047857]"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <t.icon className="h-4.5 w-4.5" aria-hidden="true" />
              <span>{t.label}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="absolute top-1.5 right-[18%] rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-extrabold leading-none text-white">
                  {t.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
