/**
 * Deterministic pure-JS rule-based fallback analyzer (Fallback 3).
 * Used when GEMINI_API_KEY is missing or the Gemini API fails/times out.
 */

import { verifyExtractedItems, findNormalizedSubstring } from "./verifier.js";
import { evaluateMandatoryChecklist } from "./checklist.js";
import { calculateReadinessScore, rankQuestionsByRisk } from "./scoring.js";

const VAGUE_WORDS = [
  { term: "modern", reason: "Subjective visual style; different people picture different aesthetics." },
  { term: "simple", reason: "Can mean fewer pages, minimal visuals, or fewer features." },
  { term: "ASAP", reason: "Urgent intent, but gives no target calendar date or week count." },
  { term: "soon", reason: "Implies near-term launch without specifying a date." },
  { term: "cheap", reason: "Price expectations vary widely without a numeric budget range." },
  { term: "quickly", reason: "No concrete timeline or number of days/weeks." },
  { term: "fast", reason: "Could refer to turnaround speed or site performance." },
  { term: "nice", reason: "Subjective aesthetic term with no measurable criteria." },
  { term: "clean", reason: "Subjective layout preference needing visual examples." },
  { term: "flexible", reason: "Open-ended constraint that conflicts with strict cost limits." },
];

/**
 * Runs deterministic rule-based extraction, verification, checklist evaluation,
 * conflict detection, and risk-ranked question generation.
 */
export function runBasicFallbackAnalysis(requestText, role = "freelancer") {
  const rawConfirmed = [];

  // 1. Deliverables extraction (regex with exact quote slicing)
  const deliverablePatterns = [
    /(?:i\s+run\s+a\s+[^.!?\n]*?and\s+need\s+a\s+[^.!?\n]+)/i,
    /(?:need|want|looking\s+for|build|create)\s+(?:a|an)\s+(?:new\s+)?([a-z0-9\s-]{2,40}?(?:website|web\s+app|mobile\s+app|app|store|shop|portal|landing\s+page|dashboard|platform|logo|brand(?:ing)?|brochure|flyer|poster))/i,
  ];
  for (const pat of deliverablePatterns) {
    const m = requestText.match(pat);
    if (m) {
      const quote = m[0].trim();
      const target = m[1] ? m[1].trim() : quote;
      const isBakery = /\bbakery\b/i.test(quote);
      const summary = isBakery
        ? "Deliverable: website for a small bakery"
        : `Deliverable: ${target.toLowerCase()}`;
      rawConfirmed.push({
        id: `conf-deliv-${rawConfirmed.length + 1}`,
        category: "deliverables",
        summary,
        quote,
      });
      break;
    }
  }

  // 2. Features extraction
  const featureClauseMatch = requestText.match(/(?:with\s+a\s+menu[^.!?\n]*|also\s+add\s+[^.!?\n]*|features?\s*(?:include|:)\s*[^.!?\n]*)/gi) || [];
  featureClauseMatch.forEach((clause, idx) => {
    const cleanClause = clause.trim();
    const hasMenu = /\bmenu\b/i.test(cleanClause);
    const hasOrder = /\border(?:ing)?\b/i.test(cleanClause);
    const hasChat = /\bchat\b/i.test(cleanClause);
    const hasPayments = /\bpayments?\b/i.test(cleanClause);

    const parts = [];
    if (hasMenu) parts.push("menu");
    if (hasOrder) parts.push("ordering");
    if (hasChat) parts.push("chat");
    if (hasPayments) parts.push("payments");

    rawConfirmed.push({
      id: `conf-feat-${idx + 1}`,
      category: "features",
      summary: parts.length > 0 ? `Feature: ${parts.join(", ")}` : `Feature: ${cleanClause.toLowerCase()}`,
      quote: cleanClause,
    });
  });

  // 3. Responsibilities / Client-provided assets
  const respMatches = requestText.match(/(?:i(?:'ll|\s+will)\s+(?:send|provide|supply)\s+[^.!?\n]+|we\s+(?:will|can)\s+(?:send|provide|supply)\s+[^.!?\n]+)/gi) || [];
  respMatches.forEach((clause, idx) => {
    const cleanClause = clause.trim();
    const assetMatch = cleanClause.match(/(?:send|provide|supply)\s+(?:the\s+)?([^.!?\n]+)/i);
    const asset = assetMatch ? assetMatch[1].trim().toLowerCase() : "assets";
    rawConfirmed.push({
      id: `conf-resp-${idx + 1}`,
      category: "responsibilities",
      summary: `Client provides: ${asset}`,
      quote: cleanClause,
    });
  });

  // 4. Concrete Dates / Numbers (if any explicit date or page count exists)
  const pageMatch = requestText.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:pages?|screens?)\b/i);
  if (pageMatch) {
    rawConfirmed.push({
      id: "conf-pages-1",
      category: "constraints",
      summary: `Scope: ${pageMatch[0].toLowerCase()}`,
      quote: pageMatch[0],
    });
  }

  const dateMatch = requestText.match(/\b(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s+\d{4})?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i);
  if (dateMatch) {
    rawConfirmed.push({
      id: "conf-date-1",
      category: "dates",
      summary: `Target date: ${dateMatch[0]}`,
      quote: dateMatch[0],
    });
  }

  const budgetMatch = requestText.match(/(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|INR|CAD|AUD)\b)/i);
  if (budgetMatch) {
    rawConfirmed.push({
      id: "conf-budget-1",
      category: "constraints",
      summary: `Budget: ${budgetMatch[0]}`,
      quote: budgetMatch[0],
    });
  }

  // 5. Vague words detection (Unclear)
  const rawUnclear = [];
  const vagueTerms = [];
  for (const vw of VAGUE_WORDS) {
    const regex = new RegExp(`\\b${vw.term}\\b`, "gi");
    let match;
    while ((match = regex.exec(requestText)) !== null) {
      const exactTerm = match[0];
      const sub = findNormalizedSubstring(requestText, exactTerm);
      if (sub.matched) {
        vagueTerms.push({
          id: `vague-${vagueTerms.length + 1}`,
          term: exactTerm,
          quote: exactTerm,
          startIndex: match.index,
          endIndex: match.index + exactTerm.length,
          reason: vw.reason,
        });
        rawUnclear.push({
          id: `unclear-${rawUnclear.length + 1}`,
          category: ["ASAP", "soon", "quickly", "fast"].includes(vw.term) ? "dates" : "constraints",
          summary: `Unclear term: "${exactTerm}"`,
          quote: exactTerm,
          reason: vw.reason,
        });
      }
    }
  }

  // Verify confirmed & unclear items through the deterministic verifier
  const { verifiedItems: confirmed, failedItems: needsReview } = verifyExtractedItems(
    requestText,
    rawConfirmed,
    "Confirmed"
  );
  const { verifiedItems: unclear } = verifyExtractedItems(
    requestText,
    rawUnclear,
    "Unclear"
  );

  // 6. Conflict heuristics
  const conflicts = [];
  const hasSimple = /\b(simple|minimal|basic)\b/i.test(requestText);
  const hasComplexFeatures =
    (/\border/i.test(requestText) && (/\bchat\b/i.test(requestText) || /\bpayment/i.test(requestText))) ||
    (/\bpayment/i.test(requestText) && /\bchat\b/i.test(requestText));
  if (hasSimple && hasComplexFeatures) {
    conflicts.push({
      id: "conflict-scope-1",
      title: "Scope complexity conflict",
      description: '"simple" vs ordering, chat and payments',
      quotes: ["simple", "a way for people to order", "chat and payments"].filter((q) =>
        requestText.toLowerCase().includes(q.toLowerCase())
      ),
    });
  }

  const hasFlexibleBudget = /\bflexible\b/i.test(requestText) && /\bbudget\b/i.test(requestText);
  const hasCheap = /\b(cheap|low[- ]cost|inexpensive)\b/i.test(requestText);
  if (hasFlexibleBudget && hasCheap) {
    conflicts.push({
      id: "conflict-budget-1",
      title: "Budget expectation conflict",
      description: '"flexible" budget vs "keep it cheap"',
      quotes: ["Budget is flexible", "keep it cheap"].filter((q) =>
        requestText.toLowerCase().includes(q.toLowerCase())
      ),
    });
  }

  // 7. Mandatory 5 missing decisions
  const missingChecklist = evaluateMandatoryChecklist({
    requestText,
    confirmedItems: confirmed,
    userAdditions: [],
  });
  const missing = missingChecklist.filter((c) => c.status === "Missing");

  // 8. Readiness Score
  const { readinessScore, breakdown } = calculateReadinessScore({
    confirmedItems: confirmed,
    mandatoryChecklist: missingChecklist,
    unclearItems: unclear,
    conflicts,
    userAdditions: [],
  });

  // 9. Risk-ranked questions
  const questions = buildQuestions({
    missing,
    conflicts,
    vagueTerms,
    requestText,
    role,
  });

  return {
    confirmed,
    needsReview,
    unclear,
    missing,
    mandatoryChecklist: missingChecklist,
    vagueTerms,
    conflicts,
    readinessScore,
    scoreBreakdown: breakdown,
    questions: rankQuestionsByRisk(questions),
    mode: "basic_fallback",
    isBasicMode: true,
  };
}

export function buildQuestions({ missing, conflicts, vagueTerms, requestText, role }) {
  const isClient = role === "client";
  const hasMenuOrOrder = /\b(menu|order|ordering)\b/i.test(requestText);
  const questions = [];

  for (const m of missing) {
    if (m.id === "pages_scope") {
      questions.push({
        id: "q-pages",
        decisionId: "pages_scope",
        riskTier: "High risk",
        topic: "Number of pages",
        subtext: "Missing decision. The request never says.",
        question: isClient
          ? "How many pages do you need on your website?"
          : "How many pages does the client need on the website?",
        options: hasMenuOrOrder
          ? [
              "1 page (Home, Menu & Order form combined)",
              "3–4 pages (Home, Menu, Order, Contact)",
              "5+ pages (includes About, Gallery, FAQ)",
            ]
          : [
              "1 landing page",
              "3–5 core pages",
              "6+ pages with custom sections",
            ],
      });
    } else if (m.id === "content_owner") {
      questions.push({
        id: "q-content-owner",
        decisionId: "content_owner",
        riskTier: "High risk",
        topic: m.title,
        subtext: isClient
          ? "You offered to send photos, but written text was not mentioned."
          : "Client offered photos, but never said who writes the menu text or copy.",
        question: hasMenuOrOrder
          ? isClient
            ? "Who will write the menu descriptions and website text?"
            : "Who writes the menu text and page copy?"
          : isClient
            ? "Who will write the website text and copy?"
            : "Who is responsible for writing the text and supplying remaining assets?",
        options: [
          isClient ? "I will provide all final text and menu copy" : "Client provides all final text and menu copy",
          isClient ? "I will send rough notes; freelancer polishes copy" : "Client sends rough notes; freelancer writes/polishes copy",
          isClient ? "Freelancer writes all text from scratch" : "Freelancer writes all text from scratch (extra scope)",
        ],
      });
    } else if (m.id === "feature_workflow") {
      questions.push({
        id: "q-feature-flow",
        decisionId: "feature_workflow",
        riskTier: "High risk",
        topic: m.title,
        subtext: "Missing decision. Different workflows require vastly different effort.",
        question: hasMenuOrOrder
          ? isClient
            ? "How should customers place orders and pay?"
            : "How should ordering, chat, and payments work?"
          : "How should the requested features work step-by-step?",
        options: hasMenuOrOrder
          ? [
              "Simple order request form (pickup only, pay at pickup)",
              "Online cart + Stripe/card checkout for pickup & local delivery",
              "Link to existing ordering platform + contact chat",
            ]
          : [
              "Simple contact/inquiry form",
              "Full interactive workflow with online checkout",
              "Embed or link to third-party tool",
            ],
      });
    } else if (m.id === "launch_date") {
      questions.push({
        id: "q-launch-date",
        decisionId: "launch_date",
        riskTier: "High risk",
        topic: "Exact launch date",
        subtext: "Vague urgency ('ASAP'/'soon') is not a workable deadline.",
        question: isClient
          ? "What is your exact target launch date?"
          : "What exact target launch date should we confirm?",
        options: [
          "Within 2 weeks (requires minimal scope)",
          "Within 4 weeks (standard timeline)",
          "Specific calendar date (write exact date below)",
        ],
      });
    } else if (m.id === "definition_of_done") {
      questions.push({
        id: "q-done",
        decisionId: "definition_of_done",
        riskTier: "High risk",
        topic: 'What "finished" means',
        subtext: "Missing decision. Prevents endless late-stage changes.",
        question: isClient
          ? "What needs to happen for you to consider the project finished?"
          : 'What is the agreed "definition of done" for final handoff?',
        options: [
          "Live on client domain + 2 revision rounds completed",
          "Staging preview approved + code/files handed off",
          "Live with 1 test order verified + 1 revision round",
        ],
      });
    }
  }

  if (conflicts.length > 0) {
    questions.push({
      id: "q-conflict",
      decisionId: "conflict",
      riskTier: "High risk",
      topic: "Conflicting expectations",
      subtext: conflicts.map((c) => c.description).join(" | "),
      question: isClient
        ? "If budget is tight, which priority matters most right now?"
        : "Which trade-off should we propose to resolve the scope/budget conflict?",
      options: [
        "Keep it simple & affordable first (menu + inquiry form, add chat/payments later)",
        "Keep all features (ordering, chat, payments) with an expanded budget",
        "Discuss phased delivery (Phase 1 launch, Phase 2 ordering/chat)",
      ],
    });
  }

  const hasVisualVague = vagueTerms.some((v) =>
    ["modern", "clean", "nice", "simple"].includes(v.term.toLowerCase())
  );
  if (hasVisualVague) {
    questions.push({
      id: "q-visual-style",
      decisionId: "visual_style",
      riskTier: "Low risk",
      topic: "Visual style ('modern' / 'simple')",
      subtext: "Subjective term—low rework risk if clarified with examples.",
      question: isClient
        ? "Can you share 1–2 websites whose style you like?"
        : "What visual direction should we confirm for 'modern and simple'?",
      options: [
        "Warm & photo-focused layout with large menu cards",
        "Minimalist typography-first layout with clean whitespace",
        "Will share 2 reference websites before design starts",
      ],
    });
  }

  return questions;
}

export function stripOptionParentheticals(optionText) {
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
