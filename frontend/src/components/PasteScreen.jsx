import React from "react";
import { Sparkles, Lock, AlertCircle, ArrowRight, FileText } from "lucide-react";

export const BAKERY_EXAMPLE =
  "Hi! I run a small bakery and need a website. Something modern and simple, with a menu and a way for people to order. I'll send the photos. Need it ASAP, my launch is soon. Also add chat and payments. Budget is flexible but keep it cheap.";

const MAX_CHARS = 4000;

export default function PasteScreen({
  requestText,
  onChangeText,
  onAnalyze,
  isLoading,
  error,
  role,
}) {
  const charCount = requestText.length;
  const overLimit = charCount > MAX_CHARS;
  const isEmpty = requestText.trim().length === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#2563EB] ring-1 ring-blue-200">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Every quote is code-verified
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Turn messy client requests into verified briefs
        </h1>
        <p className="text-sm text-slate-600 sm:text-base">
          {role === "freelancer"
            ? "Paste a client message to separate confirmed facts, vague words, conflicts, and missing decisions before quoting."
            : "Paste your project message to see what is clear, what sounds vague, and which key decisions still need your answer."}
        </p>
      </div>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="client-request-input" className="text-sm font-semibold text-slate-900">
            Client request message
          </label>
          <button
            type="button"
            onClick={() => onChangeText(BAKERY_EXAMPLE)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Load Bakery Example
          </button>
        </div>

        <textarea
          id="client-request-input"
          rows={7}
          value={requestText}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Paste the client's email, DM, or project inquiry here..."
          className={`w-full rounded-lg border p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
            overLimit
              ? "border-red-300 focus:border-red-500 focus:ring-red-200"
              : "border-[#E2E8F0] focus:border-[#2563EB] focus:ring-blue-100"
          }`}
        />

        <div className="mt-2 flex items-center justify-between text-xs">
          <span className="text-slate-500">
            Every extracted quote is checked against this exact text by deterministic code.
          </span>
          <span
            className={`font-mono font-semibold ${
              overLimit ? "text-[#991B1B]" : "text-slate-500"
            }`}
          >
            {charCount} / {MAX_CHARS}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col items-end gap-2">
          <button
            type="button"
            disabled={isEmpty || overLimit || isLoading}
            onClick={onAnalyze}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            {isLoading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Analyzing & Verifying...
              </>
            ) : (
              <>
                Analyze Request
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
          {isLoading && (
            <p role="status" className="text-xs text-slate-500">
              Waking up the server, this can take up to a minute.
            </p>
          )}
        </div>
      </section>

      {/* Prominent Privacy Notice Box */}
      <aside
        aria-label="Privacy notice"
        className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs leading-relaxed text-slate-600 shadow-xs"
      >
        <div className="mt-0.5 rounded-md bg-slate-100 p-1.5 text-slate-700">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-slate-800">Privacy & Stateless Session Notice</p>
          <p className="mt-0.5">
            BriefReady does not store your request, but sends the text to a third-party AI service
            for analysis. Please do not paste passwords, personal data, or sensitive client details.
          </p>
        </div>
      </aside>
    </div>
  );
}
