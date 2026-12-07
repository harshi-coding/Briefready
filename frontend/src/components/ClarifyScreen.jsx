import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Info,
  MessageSquarePlus,
} from "lucide-react";
import { evaluateFollowup } from "../api/client.js";

function formatRiskBadge(riskTier) {
  if (riskTier === "High risk") {
    return {
      label: "High risk if guessed",
      shortLabel: "High risk",
      classes: "bg-[#FEE2E2] text-[#991B1B]",
    };
  }
  if (riskTier === "Medium risk") {
    return {
      label: "Medium risk",
      shortLabel: "Medium risk",
      classes: "bg-[#FEF3C7] text-[#92400E]",
    };
  }
  return {
    label: "Low risk",
    shortLabel: "Low risk",
    classes: "bg-slate-100 text-slate-700",
  };
}

function getRoleQuestionCopy(q, role) {
  if (role !== "client") return q;
  const rewrittenQuestion = (q.question || "")
    .replace(/\bthe client\b/gi, "you")
    .replace(/\bdoes the client\b/gi, "do you")
    .replace(/\bClient\b/g, "You");
  return {
    ...q,
    question: rewrittenQuestion,
  };
}

function requiresTypedText(text) {
  return Boolean(text && /(?:write[\s\S]*\bbelow\b|write your own answer)/i.test(text));
}

function parseOptionLabel(optionText) {
  if (!optionText || typeof optionText !== "string") {
    return { plainChoice: "", helpText: "" };
  }
  const details = [];
  const plainChoice = optionText
    .replace(/\s*\(([^)]*)\)/g, (_, inner) => {
      const trimmedInner = inner.trim();
      if (trimmedInner) details.push(trimmedInner);
      return "";
    })
    .replace(/\s{2,}/g, " ")
    .trim();
  return {
    plainChoice: plainChoice || optionText.trim(),
    helpText: details.join(" · "),
  };
}

function isLocallyVagueAnswer(trimmed) {
  if (!trimmed) return true;
  if (/\b(?:i\s+don'?t\s+know|i\s+do\s+not\s+know|don'?t\s+know|dont\s+know|not\s+sure|no\s+idea|idk|unsure|maybe|tbd|soon|asap|later|whatever)\b/i.test(trimmed)) {
    return true;
  }
  const words = trimmed.split(/\s+/).filter((w) => w.replace(/[^a-z0-9]/g, "").length > 1);
  return words.length < 3 && !/\d/.test(trimmed);
}

export default function ClarifyScreen({
  questions = [],
  answersByQuestionId = {},
  onSaveAnswer,
  onUpdateBrief,
  role,
  isUpdating,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedMode, setSelectedMode] = useState({}); // questionId -> "option:<idx>" | "custom"
  const [customDrafts, setCustomDrafts] = useState({}); // questionId -> string
  const [followUpState, setFollowUpState] = useState({}); // questionId -> { count, prompt, checking }
  const [copiedToast, setCopiedToast] = useState(false);

  if (questions.length === 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-[#E2E8F0] bg-white p-6 text-center shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">No open clarification questions</h2>
        <p className="mt-1 text-sm text-slate-600">
          Your request covered the key decisions. Proceed to the Editable Brief.
        </p>
        <button
          type="button"
          onClick={onUpdateBrief}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          Go to Editable Brief
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const safeIndex = Math.min(activeIndex, questions.length - 1);
  const rawQuestion = questions[safeIndex];
  const activeQ = getRoleQuestionCopy(rawQuestion, role);
  const savedAnswer = answersByQuestionId[activeQ.id];
  const currentMode =
    selectedMode[activeQ.id] ||
    (savedAnswer?.optionIndex !== undefined
      ? `option:${savedAnswer.optionIndex}`
      : savedAnswer?.isCustom
      ? "custom"
      : "");
  const customText = customDrafts[activeQ.id] ?? (savedAnswer?.isCustom ? savedAnswer.answer : "");
  const qFollowUp = followUpState[activeQ.id] || { count: 0, prompt: null, checking: false };
  const badge = formatRiskBadge(activeQ.riskTier);

  const handleSelectOption = (opt, optIdx) => {
    setSelectedMode((prev) => ({ ...prev, [activeQ.id]: `option:${optIdx}` }));
    setFollowUpState((prev) => ({ ...prev, [activeQ.id]: { count: 0, prompt: null, checking: false } }));

    if (requiresTypedText(opt)) {
      // Never save option placeholder text; keep To be confirmed until user types and saves
      if (!savedAnswer?.isCustom || savedAnswer?.optionIndex !== optIdx) {
        onSaveAnswer(activeQ, null);
      }
      return;
    }

    const { plainChoice } = parseOptionLabel(opt);
    onSaveAnswer(activeQ, {
      answer: plainChoice,
      isCustom: false,
      optionIndex: optIdx,
      status: role === "freelancer" ? "needs client confirmation" : "client clarification",
      isVague: false,
    });
  };

  const handleSelectCustomMode = () => {
    setSelectedMode((prev) => ({ ...prev, [activeQ.id]: "custom" }));
    if (savedAnswer && !savedAnswer.isCustom) {
      onSaveAnswer(activeQ, null);
    }
  };

  const handleSaveCustomAnswer = async (optionIdx = undefined) => {
    const trimmed = customText.trim();
    if (!trimmed || requiresTypedText(trimmed)) return;

    setFollowUpState((prev) => ({
      ...prev,
      [activeQ.id]: { ...qFollowUp, checking: true },
    }));

    try {
      const res = await evaluateFollowup({
        question: activeQ.question,
        userAnswer: trimmed,
        followUpCount: qFollowUp.count,
        role,
      });

      if (res.needsFollowUp && qFollowUp.count === 0) {
        setFollowUpState((prev) => ({
          ...prev,
          [activeQ.id]: {
            count: 1,
            prompt: res.followUpQuestion,
            checking: false,
          },
        }));
        return;
      }

      const finalStatus =
        res.resolved === false
          ? "To be confirmed"
          : role === "freelancer"
          ? "needs client confirmation"
          : "client clarification";
      setFollowUpState((prev) => ({
        ...prev,
        [activeQ.id]: { count: qFollowUp.count, prompt: null, checking: false },
      }));
      onSaveAnswer(activeQ, {
        answer: trimmed,
        isCustom: true,
        ...(optionIdx !== undefined ? { optionIndex: optionIdx } : {}),
        status: finalStatus,
        isVague: res.resolved === false,
      });
    } catch {
      const vagueFallback = isLocallyVagueAnswer(trimmed);
      if (vagueFallback && qFollowUp.count === 0) {
        setFollowUpState((prev) => ({
          ...prev,
          [activeQ.id]: {
            count: 1,
            prompt: "That note is still a bit vague. Could you share a concrete date, number, or specific rule?",
            checking: false,
          },
        }));
        return;
      }
      onSaveAnswer(activeQ, {
        answer: trimmed,
        isCustom: true,
        ...(optionIdx !== undefined ? { optionIndex: optionIdx } : {}),
        status: vagueFallback
          ? "To be confirmed"
          : role === "freelancer"
          ? "needs client confirmation"
          : "client clarification",
        isVague: vagueFallback,
      });
      setFollowUpState((prev) => ({
        ...prev,
        [activeQ.id]: { ...qFollowUp, prompt: null, checking: false },
      }));
    }
  };

  const handleCopyQuestions = async () => {
    const header =
      role === "freelancer"
        ? "Hi! Thanks for reaching out. Before I put together an accurate quote and timeline, could you clarify these quick points?"
        : "Project Clarifications Needed:";
    const lines = questions.map((q, idx) => {
      const rq = getRoleQuestionCopy(q, role);
      return `${idx + 1}. [${rq.riskTier}] ${rq.question}`;
    });
    const text = `${header}\n\n${lines.join("\n")}`;
    await navigator.clipboard.writeText(text);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2200);
  };

  const renderTypedAnswerBox = (optionIdx = undefined) => {
    const trimmedDraft = customText.trim();
    const isPlaceholderDraft = requiresTypedText(trimmedDraft);
    const saveDisabled = !trimmedDraft || isPlaceholderDraft || qFollowUp.checking;

    return (
      <div className="mt-3 space-y-2.5 pl-7">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={customText}
            onChange={(e) =>
              setCustomDrafts((prev) => ({ ...prev, [activeQ.id]: e.target.value }))
            }
            placeholder="Type a specific, concrete answer..."
            className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="button"
            disabled={saveDisabled}
            onClick={() => handleSaveCustomAnswer(optionIdx)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 cursor-pointer"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            {qFollowUp.checking ? "Checking..." : "Save answer"}
          </button>
        </div>

        {!trimmedDraft && (
          <p className="text-xs text-slate-500">
            Please type an answer above before saving (stays “To be confirmed” until saved).
          </p>
        )}

        {qFollowUp.prompt && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-[#FEF3C7] p-3 text-xs text-[#92400E]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Quick follow-up (1 round max):</p>
              <p className="mt-0.5">{qFollowUp.prompt}</p>
            </div>
          </div>
        )}

        {savedAnswer?.isCustom && savedAnswer?.status === "To be confirmed" && !qFollowUp.prompt && (
          <p className="text-xs font-semibold text-[#92400E]">
            Saved as “To be confirmed” (answer remained open-ended after follow-up).
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Focused Interactive Question Card */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB] ring-1 ring-blue-200">
            Question {safeIndex + 1} of {questions.length}
          </span>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.classes}`}>
            {badge.label}
          </span>
        </div>

        <h1 className="mt-4 text-lg font-bold text-slate-900 sm:text-xl">{activeQ.question}</h1>
        <p className="mt-1 text-sm text-slate-600">{activeQ.subtext}</p>

        {/* Radio Options */}
        <div role="radiogroup" aria-label={activeQ.question} className="mt-5 space-y-2.5">
          {(activeQ.options || []).map((opt, idx) => {
            const isSelected = currentMode === `option:${idx}`;
            const needsInput = requiresTypedText(opt);
            const { plainChoice, helpText } = parseOptionLabel(opt);
            return (
              <div
                key={idx}
                className={`rounded-xl border p-3.5 text-sm transition-all ${
                  isSelected
                    ? "border-[#2563EB] bg-blue-50/50 text-slate-900 ring-1 ring-[#2563EB]"
                    : "border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name={`q-${activeQ.id}`}
                    checked={isSelected}
                    onChange={() => handleSelectOption(opt, idx)}
                    className="mt-0.5 h-4 w-4 accent-[#2563EB]"
                  />
                  <span>
                    <span className="font-medium">{plainChoice}</span>
                    {helpText && (
                      <span className="mt-0.5 block text-xs font-normal text-slate-500">
                        {helpText}
                      </span>
                    )}
                  </span>
                </label>
                {isSelected && needsInput && renderTypedAnswerBox(idx)}
              </div>
            );
          })}

          {/* Write your own answer */}
          <div
            className={`rounded-xl border p-3.5 transition-all ${
              currentMode === "custom"
                ? "border-[#2563EB] bg-blue-50/30 ring-1 ring-[#2563EB]"
                : "border-[#E2E8F0] bg-white hover:bg-slate-50"
            }`}
          >
            <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-slate-800">
              <input
                type="radio"
                name={`q-${activeQ.id}`}
                checked={currentMode === "custom"}
                onChange={handleSelectCustomMode}
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>Write your own answer</span>
            </label>

            {currentMode === "custom" && renderTypedAnswerBox(undefined)}
          </div>
        </div>

        {/* Light Blue Callout Box */}
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
          <p>
            Options are suggestions, not facts. Your pick is saved as{" "}
            <strong className="text-slate-900">
              “Added by user, not in the original request”
            </strong>
            .
          </p>
        </div>

        {/* Prev / Next Question Nav */}
        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={safeIndex === questions.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Next question
          </button>
        </div>
      </section>

      {/* Next questions, ranked by risk */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Next questions, ranked by risk
        </h2>
        <div className="mt-3 divide-y divide-slate-100">
          {questions.map((q, idx) => {
            const qBadge = formatRiskBadge(q.riskTier);
            const isActive = idx === safeIndex;
            const savedForQ = answersByQuestionId[q.id];
            const answered = Boolean(savedForQ && !savedForQ.isVague && savedForQ.status !== "To be confirmed");
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`flex w-full items-center justify-between gap-3 py-2.5 px-2 text-left transition-colors rounded-lg cursor-pointer ${
                  isActive ? "bg-blue-50/60" : "hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      answered
                        ? "bg-[#DCFCE7] text-[#166534]"
                        : isActive
                        ? "bg-[#2563EB] text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {answered ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <span className="truncate text-sm font-medium text-slate-800">
                    {q.topic || q.question}
                  </span>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${qBadge.classes}`}>
                  {qBadge.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyQuestions}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy questions
          </button>
          {copiedToast && (
            <span role="status" className="text-xs font-semibold text-[#166534]">
              Copied to clipboard!
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={isUpdating}
          onClick={onUpdateBrief}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:bg-slate-300 cursor-pointer"
        >
          {isUpdating ? "Updating brief..." : "Update brief"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
