import React from "react";
import { RotateCcw, ShieldCheck } from "lucide-react";

const STEPS = [
  { id: 1, label: "1. Input" },
  { id: 2, label: "2. Review" },
  { id: 3, label: "3. Clarify" },
  { id: 4, label: "4. Brief" },
  { id: 5, label: "5. Proposal" },
];

export default function Header({
  currentStep,
  maxUnlockedStep,
  briefConfirmed,
  onSelectStep,
  role,
  onChangeRole,
  onStartOver,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand */}
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-[#2563EB]">BriefReady</span>
            <span className="ml-2 hidden text-xs font-medium text-slate-500 xl:inline">
              Requirement Clarification
            </span>
          </div>
        </div>

        {/* Center: Step Indicator */}
        <nav aria-label="Workflow steps" className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto pb-1 lg:order-2 lg:w-auto lg:pb-0">
          {STEPS.map((step, idx) => {
            const isCurrent = currentStep === step.id;
            const isProposalLocked = step.id === 5 && !briefConfirmed;
            const isAccessible = step.id <= maxUnlockedStep && !isProposalLocked;

            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  disabled={!isAccessible}
                  onClick={() => isAccessible && onSelectStep(step.id)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    isCurrent
                      ? "bg-[#2563EB] text-white"
                      : isAccessible
                      ? "bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      : "bg-transparent text-slate-400 cursor-not-allowed"
                  }`}
                >
                  {step.label}
                </button>
                {idx < STEPS.length - 1 && (
                  <span className="text-xs text-slate-300 select-none" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Right: Role Toggle + Start Over */}
        <div className="order-2 flex items-center gap-2.5 lg:order-3">
          <div
            role="group"
            aria-label="Perspective role"
            className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
          >
            {["freelancer", "client"].map((option) => {
              const active = role === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => onChangeRole(option)}
                  aria-pressed={active}
                  className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    active
                      ? "bg-white text-[#2563EB] shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onStartOver}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Start over
          </button>
        </div>
      </div>
    </header>
  );
}
