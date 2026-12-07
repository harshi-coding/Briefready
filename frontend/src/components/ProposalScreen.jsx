import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Mail,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

const PROPOSAL_TEMPLATES = [
  {
    id: "formal_sow",
    label: "Formal SOW",
    description: "Structured scope, pending items & agreement",
    icon: FileText,
  },
  {
    id: "client_email",
    label: "Client Email",
    description: "Subject line, greeting & ready-to-send reply",
    icon: Mail,
  },
  {
    id: "executive_brief",
    label: "Executive Brief",
    description: "Scannable objective, scope & open blockers",
    icon: Zap,
  },
];

export default function ProposalScreen({
  proposalData,
  proposalText,
  onChangeProposalText,
  selectedTemplate = "formal_sow",
  onSelectTemplate,
  isLoading,
  error,
  role,
  isBasicMode,
  confirmedItems = [],
  userAdditions = [],
}) {
  const [hasReviewed, setHasReviewed] = useState(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const [showSourceCheck, setShowSourceCheck] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);

  // Require explicit re-confirmation whenever template or generated proposal changes
  useEffect(() => {
    setHasReviewed(false);
  }, [selectedTemplate, proposalData]);

  const flaggedItems = proposalData?.flaggedItems || [];
  const validSuggestions = (userAdditions || []).filter(
    (u) => u && u.answer && !u.isVague && u.status !== "To be confirmed"
  );

  const handleCopyProposal = async () => {
    if (!hasReviewed) return;
    await navigator.clipboard.writeText(proposalText);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2400);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Header & Verification Badges */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {role === "freelancer"
                ? "Checked Formal Proposal (Freelancer Draft)"
                : "Checked Scope Summary (Client Draft)"}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Built strictly from confirmed items, with user additions clearly separated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB] ring-1 ring-blue-200">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {isBasicMode ? "Template-generated (Basic Mode)" : "AI-generated draft"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-semibold text-[#166534]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Code-verified: no unsupported dates, numbers, or promises
            </span>
          </div>
        </div>

        {/* Selectable Proposal Pattern / Template */}
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Proposal pattern
          </p>
          <div
            role="radiogroup"
            aria-label="Proposal pattern"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {PROPOSAL_TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              const active = selectedTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isLoading}
                  onClick={() => onSelectTemplate?.(tpl.id)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    active
                      ? "border-[#2563EB] bg-blue-50/60 ring-1 ring-[#2563EB]"
                      : "border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100"
                  }`}
                >
                  <div
                    className={`mt-0.5 rounded-lg p-1.5 ${
                      active ? "bg-[#2563EB] text-white" : "bg-white text-slate-600 border border-[#E2E8F0]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className={`text-xs font-bold ${active ? "text-[#2563EB]" : "text-slate-900"}`}>
                      {tpl.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{tpl.description}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {/* Collapsible Transparency Note if flaggedItems were caught and stripped */}
        {flaggedItems.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-[#FEF3C7] p-3.5 text-xs text-[#92400E]">
            <button
              type="button"
              onClick={() => setShowBlocked((s) => !s)}
              className="flex w-full items-center justify-between font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {flaggedItems.length} unsupported claim{flaggedItems.length > 1 ? "s" : ""} blocked by deterministic code check
              </span>
              {showBlocked ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showBlocked && (
              <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
                {flaggedItems.map((item, idx) => (
                  <li key={idx}>
                    <strong>[{item.type}]</strong> {item.reason}{" "}
                    <span className="italic text-amber-800">(Removed: “{item.removedSentence}”)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Editable Proposal Preview Box */}
        <div className="mt-5">
          <label htmlFor="proposal-editor" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Editable proposal preview ({role === "freelancer" ? "Freelancer → Client" : "Client → Freelancer"})
          </label>
          {isLoading ? (
            <div className="flex h-64 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="text-center">
                <div className="mx-auto h-7 w-7 animate-spin rounded-full border-3 border-[#2563EB] border-t-transparent" />
                <p className="mt-2.5 text-xs font-semibold text-slate-700">
                  Drafting proposal & running deterministic claim check...
                </p>
              </div>
            </div>
          ) : (
            <textarea
              id="proposal-editor"
              rows={14}
              value={proposalText}
              onChange={(e) => onChangeProposalText(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 font-sans text-sm leading-relaxed text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          )}
        </div>

        {/* Known-limits disclaimer */}
        <p className="mt-3 text-xs font-medium text-slate-500">
          Known limits: AI can make mistakes—please review before sending. BriefReady never auto-sends messages.
        </p>

        {/* Collapsible Source Check Panel (excluded from copied proposal text) */}
        <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-slate-700">
          <button
            type="button"
            aria-expanded={showSourceCheck}
            onClick={() => setShowSourceCheck((s) => !s)}
            className="flex w-full items-center justify-between font-semibold text-slate-800 cursor-pointer"
          >
            <span>Source check (for you, not copied)</span>
            {showSourceCheck ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showSourceCheck && (
            <div className="mt-3 space-y-3 border-t border-[#E2E8F0] pt-3">
              <div>
                <p className="font-semibold text-slate-800">Confirmed items &amp; client quotes</p>
                {confirmedItems.length === 0 ? (
                  <p className="mt-1 text-slate-500">No confirmed items.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {confirmedItems.map((item, idx) => (
                      <li key={item.id || idx} className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <div className="font-medium text-slate-900">{item.summary}</div>
                        <div className="mt-0.5 text-slate-600">Quote: “{item.quote}”</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="font-semibold text-slate-800">User suggestions</p>
                {validSuggestions.length === 0 ? (
                  <p className="mt-1 text-slate-500">No user suggestions added.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {validSuggestions.map((add, idx) => (
                      <li key={add.id || idx} className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                        <div className="font-medium text-slate-900">
                          {add.topic}: {add.answer}
                        </div>
                        <div className="mt-0.5 font-semibold text-[#92400E]">
                          Added by you, needs client confirmation
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Second confirmation checkbox + Copy proposal */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={hasReviewed}
              onChange={(e) => setHasReviewed(e.target.checked)}
              className="h-4 w-4 accent-[#2563EB]"
            />
            <span>I have reviewed and confirmed this proposal</span>
          </label>

          <div className="flex items-center gap-3">
            {copiedToast && (
              <span role="status" className="text-xs font-semibold text-[#166534]">
                Proposal copied!
              </span>
            )}
            <button
              type="button"
              disabled={!hasReviewed || isLoading || !proposalText.trim()}
              onClick={handleCopyProposal}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy proposal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
