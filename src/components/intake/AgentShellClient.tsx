"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Wifi,
  WifiOff,
  ClipboardPlus,
  CloudUpload,
  Wallet,
  LogOut,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import type { Profile } from "@/types/domain";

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
  children,
}: {
  user: Profile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [online, setOnline] = React.useState(true);
  const dhakaTime = useDhakaClock();

  React.useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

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

  const tabs = [
    { href: "/agent/intake", label: "Intake", icon: ClipboardPlus },
    { href: "/agent/queue", label: "Queue", icon: CloudUpload, badge: pendingCount },
    { href: "/agent/earnings", label: "Earnings", icon: Wallet },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f2f5f3] pb-24 sm:pb-10">
      {/* Obsidian-Emerald Field Telemetry Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/60 bg-[#061a14] text-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-5 min-w-0">
            <Link href="/agent/intake" className="flex items-center gap-2.5 min-w-0 group">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35 group-hover:bg-emerald-500/25 transition-colors">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold tracking-tight text-white truncate">
                    UtpadonIndex
                  </span>
                  <span className="hidden xs:inline-flex items-center rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                    Field PWA
                  </span>
                </div>
                <div className="text-[11px] font-mono text-emerald-300/85 truncate">
                  {user.agent_code || "UIX-AGT-04"} • {user.full_name}
                </div>
              </div>
            </Link>

            {/* Desktop Primary Navigation */}
            <nav aria-label="Agent navigation" className="hidden sm:flex items-center gap-1">
              {tabs.map((t) => {
                const active = pathname.startsWith(t.href);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-emerald-500 text-emerald-950 shadow-xs"
                        : "text-emerald-100/85 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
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

          {/* Live Telemetry Pills */}
          <div className="flex items-center gap-2 shrink-0">
            {dhakaTime && (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-emerald-100/90">
                <Clock className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                <span>{dhakaTime} BST</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                online
                  ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/35"
                  : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  online ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                }`}
                aria-hidden="true"
              />
              {online ? (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  <span>Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  <span>Offline</span>
                </>
              )}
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
          Offline Mode Active — visits & watermarked JPEG evidence are stored locally in IndexedDB until signal returns.
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile field navigation"
        className="sm:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[#d6dfda] bg-white/95 backdrop-blur-md grid grid-cols-3 shadow-[0_-2px_10px_rgba(6,26,20,0.06)]"
      >
        {tabs.map((t) => {
          const active = pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-bold transition-colors ${
                active
                  ? "text-emerald-800 bg-emerald-50/80 shadow-[inset_0_2px_0_#047857]"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <t.icon className="h-5 w-5" aria-hidden="true" />
              <span>{t.label}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="absolute top-1.5 right-[22%] rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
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
