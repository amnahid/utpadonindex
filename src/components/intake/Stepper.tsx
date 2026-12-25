"use client";

import { Check } from "lucide-react";

const STEPS = [
  "Identity & GPS",
  "Sourcing Intel",
  "Buying Signals",
  "Live Photos",
  "Contacts & Opt-in",
];

export function Stepper({
  currentStep,
  onSelectStep,
}: {
  currentStep: number;
  onSelectStep: (step: number) => void;
}) {
  return (
    <nav aria-label="Intake progress" className="mb-5">
      <ol className="grid grid-cols-5 gap-1.5">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const isCurrent = currentStep === stepNum;
          const isDone = currentStep > stepNum;
          return (
            <li key={label}>
              <button
                type="button"
                onClick={() => onSelectStep(stepNum)}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex w-full flex-col items-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-colors cursor-pointer ${
                  isCurrent
                    ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                    : isDone
                    ? "border-emerald-200 bg-white text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    isCurrent
                      ? "bg-emerald-700 text-white"
                      : isDone
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : stepNum}
                </span>
                <span className="text-[10px] sm:text-[11px] font-semibold leading-tight truncate max-w-full">
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
