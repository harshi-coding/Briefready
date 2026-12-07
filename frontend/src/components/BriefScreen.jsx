import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  CheckSquare,
  Copy,
  Edit3,
  PlusCircle,
  Quote,
  Sparkles,
} from "lucide-react";

export default function BriefScreen({
  analysis,
  briefEdits = {},
  onEditConfirmedRow,
  userAdditions = [],
  onAddKeywordClarification,
  checklistChecked = {},
  onToggleChecklistItem,
  onConfirmBrief,
  role,
}) {
  const [editingRowId, setEditingRowId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [expandedQuoteId, setExpandedQuoteId] = useState(null);

  // Keyword edit helper state
  const [keywordOpen, setKeywordOpen] = useState(false);
  const [selectedKeyword, setSelectedKeyword] = useState("");
  const [keywordReplacement, setKeywordReplacement] = useState("");

  const [toastMsg, setToastMsg] = useState("");

  const {
    confirmed = [],
    mandatoryChecklist = [],
    vagueTerms = [],
    readinessScore = 0,
    scoreBreakdown = {},
  } = analysis;

  const confirmedScore = scoreBreakdown.confirmedScore ?? readinessScore;
  const awaitingConfirmationScore = scoreBreakdown.awaitingConfirmationScore ?? 0;

  const isFreelancer = role === "freelancer";

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 2200);
  };

  const handleStartEdit = (item) => {
    setEditingRowId(item.id);
    setEditDraft(briefEdits[item.id] ?? item.summary);
  };

  const handleSaveEdit = (itemId) => {
    onEditConfirmedRow(itemId, editDraft.trim());
    setEditingRowId(null);
  };

  const handleSubmitKeywordEdit = (e) => {
    e.preventDefault();
    if (!selectedKeyword || !keywordReplacement.trim()) return;
    const matchVague = vagueTerms.find((v) => v.term === selectedKeyword);
    onAddKeywordClarification({
      id: `kw-${Date.now()}`,
      decisionId: "visual_style",
      topic: `Clarified keyword "${selectedKeyword}"`,
      originalQuote: matchVague?.quote || selectedKeyword,
      answer: keywordReplacement.trim(),
      status: isFreelancer ? "needs client confirmation" : "client clarification",
      isKeywordEdit: true,
    });
    setKeywordReplacement("");
    setKeywordOpen(false);
  };

  // Deliverables checklist rows: confirmed items + open decisions
  const openItems = mandatoryChecklist.filter((m) => m.status === "Missing");
  const checklistItems = [
    ...confirmed.map((c) => ({
      id: `chk-${c.id}`,
      label: briefEdits[c.id] || c.summary,
      tag: "Confirmed",
    })),
    ...(openItems.length > 0
      ? [
          {
            id: "chk-open-decisions",
            label: `Confirm ${openItems.map((o) => o.title.toLowerCase()).join(", ")}`,
            tag: "Open decision",
          },
        ]
      : []),
  ];

  const handleCopyBrief = async () => {
    const lines = [
      `BriefReady ${isFreelancer ? "Freelancer" : "Client"} Brief (Readiness: ${readinessScore}%)`,
      "",
      "CONFIRMED DETAILS (FROM ORIGINAL REQUEST):",
      ...confirmed.map((c) => {
        const display = briefEdits[c.id] || c.summary;
        const editedNote = briefEdits[c.id] ? " [Edited by user]" : "";
        return `- ${display}${editedNote} (Quote: "${c.quote}")`;
      }),
      "",
      "UNRESOLVED DECISIONS:",
      ...mandatoryChecklist
        .filter((m) => m.status !== "Confirmed")
        .map((m) => `- ${m.title}: ${m.userAnswer ? `${m.userAnswer} (Added by user)` : "To be confirmed"}`),
    ];
    if (userAdditions.length > 0) {
      lines.push("", "ADDED BY USER, NOT IN THE ORIGINAL REQUEST:");
      userAdditions.forEach((add) => {
        lines.push(
          `- ${add.topic}: ${add.answer} [${
            isFreelancer ? "needs client confirmation" : "client clarification"
          }]`
        );
      });
    }
    await navigator.clipboard.writeText(lines.join("\n"));
    showToast("Brief copied to clipboard!");
  };

  const handleCopyChecklist = async () => {
    const lines = checklistItems.map(
      (item) => `[${checklistChecked[item.id] ? "x" : " "}] ${item.label} (${item.tag})`
    );
    await navigator.clipboard.writeText(lines.join("\n"));
    showToast("Checklist copied to clipboard!");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Score Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
        <div>
          <h1 className="text-base font-bold text-slate-900">
            {isFreelancer ? "Verified Project Brief (Freelancer View)" : "Your Project Brief (Client View)"}
          </h1>
          <p className="text-xs text-slate-500">
            {isFreelancer
              ? "Confirmed client words are separated from your proposed clarifications."
              : "Review your verified details and added clarifications before generating the summary."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#2563EB] ring-1 ring-blue-200">
            Confirmed by client: {confirmedScore}%
          </span>
          <span className="rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-semibold text-[#92400E]">
            Answered, awaiting client confirmation: {awaitingConfirmationScore}%
          </span>
        </div>
      </div>

      {/* Card 1: Editable brief (Built from confirmed details only) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Editable brief</h2>
            <p className="text-xs text-slate-500">Built from confirmed details only</p>
          </div>
          <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
            Quote-backed rows
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {/* Confirmed rows */}
          {confirmed.map((item) => {
            const editedText = briefEdits[item.id];
            const isEditing = editingRowId === item.id;
            const isQuoteOpen = expandedQuoteId === item.id;

            return (
              <div key={item.id} className="py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1 min-w-[240px]">
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="flex-1 rounded-lg border border-[#2563EB] px-3 py-1.5 text-sm text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRowId(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {editedText || item.summary}
                        </span>
                        {editedText && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
                            User edit (original quote kept)
                          </span>
                        )}
                      </div>
                    )}

                    {(isQuoteOpen || editedText) && (
                      <p className="mt-1 text-xs text-slate-600">
                        Original quote: <span className="font-medium text-slate-800">“{item.quote}”</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      title={`Client quote: "${item.quote}"`}
                      onClick={() => setExpandedQuoteId(isQuoteOpen ? null : item.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534] hover:bg-emerald-200 cursor-pointer"
                    >
                      <Quote className="h-3 w-3" aria-hidden="true" />
                      quote
                    </button>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        aria-label={`Edit ${item.summary}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Mandatory / unresolved decision rows */}
          {mandatoryChecklist
            .filter((m) => m.status !== "Confirmed")
            .map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <div>
                  <span className="text-sm font-semibold text-slate-800">{m.title}</span>
                  {m.userAnswer ? (
                    <p className="text-xs text-slate-600">
                      Clarification added below: <span className="font-medium">{m.userAnswer}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500">Not stated in the original request</p>
                  )}
                </div>
                <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                  To be confirmed
                </span>
              </div>
            ))}
        </div>
      </section>

      {/* Card 2: ADDED BY USER, NOT IN THE ORIGINAL REQUEST */}
      <section
        aria-label="Added by user, not in the original request"
        className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-5 shadow-xs sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
              ADDED BY USER, NOT IN THE ORIGINAL REQUEST
            </h2>
            <p className="mt-0.5 text-xs text-indigo-700">Kept separate from the client&apos;s words.</p>
          </div>

          {vagueTerms.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedKeyword(selectedKeyword || vagueTerms[0].term);
                setKeywordOpen((o) => !o);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-50 cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Edit a keyword
            </button>
          )}
        </div>

        {keywordOpen && (
          <form
            onSubmit={handleSubmitKeywordEdit}
            className="mt-3 rounded-lg border border-indigo-200 bg-white p-3.5 space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-700">
              Clarify a vague term while preserving the client&apos;s original quote:
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={selectedKeyword}
                onChange={(e) => setSelectedKeyword(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                {vagueTerms.map((v) => (
                  <option key={v.id} value={v.term}>
                    “{v.term}”
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={keywordReplacement}
                onChange={(e) => setKeywordReplacement(e.target.value)}
                placeholder='e.g. "3-page site with clean menu layout"'
                className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs text-slate-900"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                Add clarification
              </button>
            </div>
          </form>
        )}

        {userAdditions.length === 0 ? (
          <p className="mt-4 rounded-lg border border-indigo-100 bg-white/80 p-3.5 text-xs text-slate-600">
            No user clarifications added yet. Any answers from Step 3 or keyword edits appear here—never mixed into Confirmed client quotes.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {userAdditions.map((add) => (
              <div
                key={add.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-indigo-200 bg-white p-3.5"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-500">{add.topic}</p>
                  <p className="mt-0.5 text-sm font-medium text-slate-900">{add.answer}</p>
                  {add.originalQuote && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Original quote preserved: “{add.originalQuote}”
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                  {add.status === "To be confirmed"
                    ? "To be confirmed"
                    : isFreelancer
                    ? "needs client confirmation"
                    : "client clarification"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Card 3: Deliverables checklist */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <CheckSquare className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Deliverables checklist</h2>
        </div>

        <div className="mt-3 space-y-2">
          {checklistItems.map((item) => {
            const checked = Boolean(checklistChecked[item.id]);
            return (
              <label
                key={item.id}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-100 p-3 hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleChecklistItem(item.id)}
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                  <span className={`text-sm ${checked ? "line-through text-slate-400" : "text-slate-800 font-medium"}`}>
                    {item.label}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.tag === "Confirmed"
                      ? "bg-[#DCFCE7] text-[#166534]"
                      : "bg-[#FEF3C7] text-[#92400E]"
                  }`}
                >
                  {item.tag}
                </span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyBrief}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy brief
          </button>
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy checklist
          </button>
          {toastMsg && (
            <span role="status" className="text-xs font-semibold text-[#166534]">
              {toastMsg}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onConfirmBrief}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Confirm brief
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
