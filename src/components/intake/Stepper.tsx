"use client";

import { Check, AlertCircle } from "lucide-react";

export interface StepMeta {
  num: number;
  label: string;
  shortLabel: string;
  complete: boolean;
  hasError?: boolean;
}

export function Stepper({
  steps,
  currentStep,
  onSelectStep,
}: {
  steps: StepMeta[];
  currentStep: number;
  onSelectStep: (step: number) => void;
}) {
  const completedCount = steps.filter((s) => s.complete).length;
  const pct = Math.round((completedCount / steps.length) * 100);
  const currentMeta = steps.find((s) => s.num === currentStep) ?? steps[0];

  return (
    <nav aria-label="Intake progress" className="rounded-2xl border border-[#d6dfda] bg-white p-3.5 sm:p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center rounded-md bg-emerald-950 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
            {currentStep}/{steps.length}
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            {currentMeta.label}
          </span>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
          {pct}% complete
        </span>
      </div>

      <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {steps.map((s) => {
          const isCurrent = currentStep === s.num;
          return (
            <li key={s.num}>
              <button
                type="button"
                onClick={() => onSelectStep(s.num)}
                aria-current={isCurrent ? "step" : undefined}
                className={`group flex w-full flex-col items-start gap-1.5 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                  isCurrent
                    ? "border-emerald-700 bg-emerald-50/90 shadow-xs"
                    : s.hasError
                    ? "border-rose-300 bg-rose-50/70"
                    : s.complete
                    ? "border-emerald-200 bg-white hover:bg-emerald-50/40"
                    : "border-slate-200 bg-slate-50/60 hover:bg-white"
                }`}
              >
                <div className="flex w-full items-center gap-1.5">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                      isCurrent
                        ? "bg-emerald-700 text-white"
                        : s.hasError
                        ? "bg-rose-600 text-white"
                        : s.complete
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {s.hasError ? (
                      <AlertCircle className="h-3 w-3" aria-hidden="true" />
                    ) : s.complete && !isCurrent ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      s.num
                    )}
                  </span>
                  <span
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      s.hasError
                        ? "bg-rose-400"
                        : s.complete
                        ? "bg-emerald-500"
                        : isCurrent
                        ? "bg-emerald-300"
                        : "bg-slate-200"
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <span
                  className={`w-full truncate text-[10px] sm:text-[11px] font-semibold leading-tight ${
                    isCurrent
                      ? "text-emerald-950"
                      : s.hasError
                      ? "text-rose-800"
                      : s.complete
                      ? "text-emerald-900"
                      : "text-slate-500"
                  }`}
                >
                  {s.shortLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
