"use client";

import * as React from "react";
import {
  CheckCircle2,
  Circle,
  AlertTriangle,
  ShieldAlert,
  Banknote,
  ChevronDown,
  ChevronUp,
  Save,
} from "lucide-react";

export interface ReadinessItem {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  step: number;
  warn?: boolean;
}

export function VisitReadinessPanel({
  items,
  score,
  brokerWarnings,
  lastSavedLabel,
  payoutBdt = 250,
  onJumpToStep,
}: {
  items: ReadinessItem[];
  score: number;
  brokerWarnings: string[];
  lastSavedLabel: string | null;
  payoutBdt?: number;
  onJumpToStep: (step: number) => void;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const scoreTone =
    score >= 90
      ? "text-emerald-700"
      : score >= 55
      ? "text-amber-700"
      : "text-slate-700";

  const barTone =
    score >= 90
      ? "bg-emerald-600"
      : score >= 55
      ? "bg-amber-500"
      : "bg-slate-400";

  const doneCount = items.filter((i) => i.done).length;

  const content = (
    <div className="space-y-4">
      {/* Score & Meter */}
      <div className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Audit Readiness
            </div>
            <div className="mt-0.5 text-xs text-slate-600">
              {doneCount} of {items.length} checks complete
            </div>
          </div>
          <div className={`text-2xl font-extrabold tabular-nums leading-none ${scoreTone}`}>
            {score}%
          </div>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/80">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barTone}`}
            style={{ width: `${score}%` }}
          />
        </div>
      </div>

      {/* Payout Card */}
      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
            <Banknote className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              Visit Payout
            </div>
            <div className="text-xs font-medium text-emerald-900">Upon Admin Approval</div>
          </div>
        </div>
        <div className="text-lg font-extrabold text-emerald-950 tabular-nums">৳{payoutBdt}</div>
      </div>

      {/* Checklist */}
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onJumpToStep(item.step)}
              className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 cursor-pointer"
            >
              {item.warn ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
              ) : item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-300 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <div
                  className={`text-xs font-semibold leading-tight ${
                    item.warn
                      ? "text-amber-900"
                      : item.done
                      ? "text-slate-900"
                      : "text-slate-600"
                  }`}
                >
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.detail}</div>
              </div>
              <span className="text-[10px] font-mono text-slate-400 shrink-0 mt-0.5">
                S{item.step}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {/* Real-time Anti-Broker Pre-Check */}
      {brokerWarnings.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            <span>Anti-Broker Pre-Check</span>
          </div>
          <ul className="space-y-1 text-[11px] text-rose-800 list-disc pl-4 leading-snug">
            {brokerWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Auto-save stamp */}
      {lastSavedLabel && (
        <div className="flex items-center gap-1.5 border-t border-[#edf2ef] pt-3 text-[11px] text-slate-500">
          <Save className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>Auto-saved {lastSavedLabel}</span>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block lg:sticky lg:top-20 rounded-2xl border border-[#d6dfda] bg-white p-5 shadow-[0_1px_3px_rgba(6,26,20,0.05)]">
        {content}
      </aside>

      {/* Mobile Collapsible Readiness Pill */}
      <div className="lg:hidden rounded-2xl border border-[#d6dfda] bg-white shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`text-sm font-extrabold tabular-nums ${scoreTone}`}>{score}%</div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <span>Audit Readiness</span>
                {brokerWarnings.length > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                    {brokerWarnings.length} flag{brokerWarnings.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${barTone}`}
                  style={{ width: `${score}%` }}
                />
              </div>
            </div>
          </div>
          {mobileOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
          )}
        </button>
        {mobileOpen && <div className="border-t border-[#edf2ef] px-4 py-4">{content}</div>}
      </div>
    </>
  );
}
