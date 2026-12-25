"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Wifi, WifiOff, PlusCircle, CloudUpload, Wallet, LogOut, ShieldCheck } from "lucide-react";
import { getFieldDB } from "@/lib/pwa/db";
import type { Profile } from "@/types/domain";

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
    { href: "/agent/intake", label: "Intake", icon: PlusCircle },
    { href: "/agent/queue", label: "Queue", icon: CloudUpload, badge: pendingCount },
    { href: "/agent/earnings", label: "Earnings", icon: Wallet },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f6f4] pb-20 sm:pb-8">
      {/* Top Mobile Shell Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-800/40 bg-emerald-950 text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-extrabold leading-tight truncate">
                UtpadonIndex Field
              </div>
              <div className="text-[11px] font-mono text-emerald-300 truncate">
                {user.agent_code || "UIX-AGT-04"} • {user.full_name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                online
                  ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30"
                  : "bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40"
              }`}
            >
              {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {online ? "Online" : "Offline"}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-900 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop top tab bar */}
        <nav aria-label="Agent navigation" className="hidden sm:flex mx-auto max-w-3xl gap-1 px-4 pb-2">
          {tabs.map((t) => {
            const active = pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-emerald-500 text-emerald-950"
                    : "text-emerald-100 hover:bg-emerald-900"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.label}</span>
                {typeof t.badge === "number" && t.badge > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                    {t.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      {!online && (
        <div role="status" className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs font-semibold text-amber-950">
          Signal lost — saving factory visits & watermarked photos offline to IndexedDB. Sync when back outdoors.
        </div>
      )}

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5">{children}</main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile field navigation"
        className="sm:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[#dde5e1] bg-white/95 backdrop-blur-md grid grid-cols-3"
      >
        {tabs.map((t) => {
          const active = pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-bold ${
                active ? "text-emerald-800 bg-emerald-50/70" : "text-slate-500"
              }`}
            >
              <t.icon className="h-5 w-5" aria-hidden="true" />
              <span>{t.label}</span>
              {typeof t.badge === "number" && t.badge > 0 && (
                <span className="absolute top-1.5 right-6 rounded-full bg-amber-500 px-1.5 text-[10px] font-extrabold text-white">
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
