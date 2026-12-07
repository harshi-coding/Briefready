import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  XCircle,
  ArrowRight,
  Info,
  ShieldAlert,
} from "lucide-react";

/**
 * Slices `requestText` across all confirmed, unclear/vague, and active review
 * character offsets so overlapping spans render cleanly without shifting indices.
 */
function buildTextSegments(requestText, confirmed, vagueTerms, activeTarget) {
  const points = new Set([0, requestText.length]);

  const addRange = (start, end) => {
    if (typeof start === "number" && typeof end === "number" && start >= 0 && end <= requestText.length && start < end) {
      points.add(start);
      points.add(end);
    }
  };

  confirmed.forEach((c) => addRange(c.startIndex, c.endIndex));
  vagueTerms.forEach((v) => addRange(v.startIndex, v.endIndex));
  if (activeTarget) {
    addRange(activeTarget.startIndex, activeTarget.endIndex);
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  const segments = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    const text = requestText.slice(start, end);

    const matchingConfirmed = confirmed.filter(
      (c) => typeof c.startIndex === "number" && c.startIndex <= start && c.endIndex >= end
    );
    const matchingVague = vagueTerms.filter(
      (v) => typeof v.startIndex === "number" && v.startIndex <= start && v.endIndex >= end
    );
    const isActive =
      activeTarget &&
      typeof activeTarget.startIndex === "number" &&
      activeTarget.startIndex <= start &&
      activeTarget.endIndex >= end;

    segments.push({
      key: `${start}-${end}`,
      start,
      end,
      text,
      isConfirmed: matchingConfirmed.length > 0,
      isVague: matchingVague.length > 0,
      isActive: Boolean(isActive),
    });
  }

  return segments;
}

export default function ReviewScreen({
  requestText,
  analysis,
  onReclassifyConfirmed,
  onResolveNeedsReview,
  onProceedToClarify,
  onSkipToBrief,
  onRetryWithAi,
  isRetrying = false,
}) {
  const [activeTarget, setActiveTarget] = useState(null);
  const activeRef = useRef(null);

  const {
    confirmed = [],
    needsReview = [],
    vagueTerms = [],
    missing = [],
    conflicts = [],
    readinessScore = 0,
    scoreBreakdown = {},
    isBasicMode = false,
    meta = {},
  } = analysis;

  const aiBusy = Boolean(meta?.aiBusy);

  const confirmedScore = scoreBreakdown.confirmedScore ?? readinessScore;
  const awaitingConfirmationScore = scoreBreakdown.awaitingConfirmationScore ?? 0;

  const segments = useMemo(
    () => buildTextSegments(requestText, confirmed, vagueTerms, activeTarget),
    [requestText, confirmed, vagueTerms, activeTarget]
  );

  useEffect(() => {
    if (activeTarget && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeTarget]);

  const triggerHighlight = (item, startIndex, endIndex) => {
    if (typeof startIndex !== "number" || startIndex < 0) return;
    setActiveTarget({ id: item.id, startIndex, endIndex, nonce: Date.now() });
  };

  return (
    <div className="space-y-5">
      {/* Basic Mode Banner */}
      {isBasicMode && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-[#FEF3C7] px-4 py-3 text-xs font-medium text-[#92400E]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
            {aiBusy ? (
              <>
                <span>The AI is busy right now, so these are Basic Mode results.</span>
                {onRetryWithAi && (
                  <button
                    type="button"
                    disabled={isRetrying}
                    onClick={onRetryWithAi}
                    className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#92400E] hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
                  >
                    {isRetrying ? "Retrying..." : "Retry with AI"}
                  </button>
                )}
              </>
            ) : (
              <div>
                <span className="font-bold">Basic Mode (Rule-Based):</span> Gemini API is not configured
                or unavailable, so BriefReady ran deterministic rule-based extraction and verification.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Strip: Readiness Score + Conflict Warning */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={`rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs ${conflicts.length > 0 ? "lg:col-span-5" : "lg:col-span-12"}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Readiness score
            </span>
            <span className="text-2xl font-bold text-[#2563EB]">{confirmedScore}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={confirmedScore}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Readiness score"
            className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${confirmedScore}%` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
            <span className="font-semibold text-slate-700">
              Confirmed by client: {confirmedScore}%
            </span>
            <span className="font-semibold text-slate-600">
              Answered, awaiting client confirmation: {awaitingConfirmationScore}%
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Calculated by code (informational only)
          </p>
        </div>

        {conflicts.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-[#FEE2E2] p-4 text-[#991B1B] shadow-xs lg:col-span-7"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="text-xs font-bold uppercase tracking-wider">
                Conflict warning (for you to review)
              </h2>
            </div>
            <p className="mt-1.5 text-sm font-semibold">
              {conflicts.map((c) => c.description).join("  |  ")}
            </p>
          </div>
        )}
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Original Request with inline highlights */}
        <section
          aria-label="Original request"
          className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs lg:col-span-5 lg:sticky lg:top-20 lg:self-start"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">Original request</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              Exact client text
            </span>
          </div>

          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-sm leading-7 text-slate-800 whitespace-pre-wrap">
            {segments.map((seg) => {
              if (!seg.isConfirmed && !seg.isVague && !seg.isActive) {
                return <span key={seg.key}>{seg.text}</span>;
              }
              const bgClass = seg.isVague
                ? "bg-[#FEF3C7] text-[#92400E] rounded px-0.5 font-medium"
                : seg.isConfirmed
                ? "bg-[#DCFCE7] text-[#166534] rounded px-0.5"
                : "bg-amber-100 text-amber-900 rounded px-0.5";

              return (
                <mark
                  key={`${seg.key}-${seg.isActive ? activeTarget?.nonce : "idle"}`}
                  ref={seg.isActive ? activeRef : undefined}
                  className={`${bgClass} ${seg.isActive ? "quote-pulse inline-block" : ""}`}
                >
                  {seg.text}
                </mark>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-xs bg-[#DCFCE7] ring-1 ring-[#166534]/30" />
              <span>
                <strong className="text-[#166534]">Confirmed</strong> — clearly stated, with exact quote
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-xs bg-[#FEF3C7] ring-1 ring-[#92400E]/30" />
              <span>
                <strong className="text-[#92400E]">Unclear</strong> — vague wording, shown in context
              </span>
            </div>
            <p className="pt-1 text-[11px] text-slate-500">
              A code check confirms every quote exists in this request before it is shown.
            </p>
          </div>
        </section>

        {/* Right Column: Review */}
        <section aria-label="Review findings" className="space-y-6 lg:col-span-7">
          {/* 1. CONFIRMED */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <CheckCircle2 className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                CONFIRMED ({confirmed.length})
              </h2>
              <span className="text-xs text-slate-500">Click any card to locate quote</span>
            </div>

            {confirmed.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs text-slate-500">
                No verified confirmed statements found yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {confirmed.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => triggerHighlight(item, item.startIndex, item.endIndex)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        triggerHighlight(item, item.startIndex, item.endIndex);
                      }
                    }}
                    className="group cursor-pointer rounded-xl border border-[#E2E8F0] border-l-4 border-l-[#166534] bg-white p-4 shadow-xs transition-all hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{item.summary}</h3>
                          <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                            verified
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Quote: <span className="font-medium text-slate-800">“{item.quote}”</span>
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <label htmlFor={`reclass-${item.id}`} className="sr-only">
                          Reclassify item
                        </label>
                        <select
                          id={`reclass-${item.id}`}
                          value="Confirmed"
                          onChange={(e) => onReclassifyConfirmed(item.id, e.target.value)}
                          className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <option value="Confirmed">Confirmed</option>
                          <option value="Unclear">Move to Unclear</option>
                          <option value="Dismiss">Remove item</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. NEEDS REVIEW (if any) */}
          {needsReview.length > 0 && (
            <div className="space-y-3">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#92400E]">
                <ShieldAlert className="h-4 w-4 text-[#92400E]" aria-hidden="true" />
                NEEDS REVIEW ({needsReview.length})
              </h2>
              <div className="space-y-2.5">
                {needsReview.map((item) => (
                  <div
                    key={item.id}
                    onClick={() =>
                      triggerHighlight(item, item.closestStartIndex, item.closestEndIndex)
                    }
                    className="cursor-pointer rounded-xl border border-amber-300 border-l-4 border-l-amber-600 bg-amber-50/40 p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{item.summary}</h3>
                          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
                            Needs review
                          </span>
                        </div>
                        <p className="text-xs text-[#92400E]">{item.failureReason}</p>
                        {item.closestSnippet && (
                          <p className="text-xs text-slate-600">
                            Closest snippet in request:{" "}
                            <span className="font-medium text-slate-800">“{item.closestSnippet}”</span>
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {item.closestSnippet && (
                          <button
                            type="button"
                            onClick={() => onResolveNeedsReview(item.id, "attach_closest")}
                            className="rounded-md border border-emerald-300 bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold text-[#166534] hover:bg-emerald-200 cursor-pointer"
                          >
                            Use closest quote
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResolveNeedsReview(item.id, "dismiss")}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. UNCLEAR: Vague terms panel */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#92400E]">
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
                UNCLEAR: Vague terms ({vagueTerms.length})
              </h2>
              <span className="text-xs text-slate-500">
                Shown in context. Never replaced by a guess.
              </span>
            </div>

            {vagueTerms.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No vague terms detected.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {vagueTerms.map((vt) => (
                  <button
                    key={vt.id}
                    type="button"
                    title={vt.reason}
                    onClick={() => triggerHighlight(vt, vt.startIndex, vt.endIndex)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#92400E] transition-transform hover:scale-105 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    {vt.term}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. MISSING DECISIONS */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#991B1B]">
                <XCircle className="h-4 w-4" aria-hidden="true" />
                MISSING DECISIONS ({missing.length})
              </h2>
              <span className="text-xs text-slate-500">
                No quote exists, so nothing is guessed.
              </span>
            </div>

            {missing.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs text-[#166534]">
                All 5 mandatory decisions were covered in the request.
              </div>
            ) : (
              <div className="space-y-2.5">
                {missing.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[#E2E8F0] border-l-4 border-l-[#991B1B] bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{m.title}</h3>
                      <span className="inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-semibold text-[#991B1B]">
                        Missing
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{m.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
        <p className="text-xs text-slate-600">
          Next: clarify high-risk missing decisions before building the brief.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSkipToBrief}
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            Skip to Editable Brief
          </button>
          <button
            type="button"
            onClick={onProceedToClarify}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            Proceed to Clarification Questions
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
