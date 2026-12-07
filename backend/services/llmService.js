import { GoogleGenAI, Type } from "@google/genai";
import { stripOptionParentheticals } from "../engine/basicFallback.js";

const LLM_TIMEOUT_MS = 18000;
const TOTAL_RETRY_BUDGET_MS = 25000;
const RETRY_DELAYS_MS = [1500, 3000];

const PLACEHOLDER_VALUES = new Set([
  "your_key_here",
  "your_model_here",
  "your_gemini_model",
  "your_optional_fallback_model_here",
  "your_fallback_model_here",
]);

export function getModel() {
  const model = process.env.GEMINI_MODEL?.trim();
  if (!model || PLACEHOLDER_VALUES.has(model)) return "";
  return model;
}

export function getFallbackModel() {
  const model = process.env.GEMINI_FALLBACK_MODEL?.trim();
  if (!model || PLACEHOLDER_VALUES.has(model)) return "";
  return model;
}

export function isLlmConfigured() {
  const key = process.env.GEMINI_API_KEY?.trim();
  const hasKey = Boolean(key && !PLACEHOLDER_VALUES.has(key));
  if (!hasKey) return false;
  const model = getModel();
  if (!model) {
    console.warn("GEMINI_MODEL is not set; running in Basic Mode.");
    return false;
  }
  return true;
}

function getClient() {
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

async function withTimeout(promise, ms = LLM_TIMEOUT_MS) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Gemini API request timed out")), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

export function extractHttpStatus(err) {
  if (!err) return null;
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  if (typeof err.code === "number") return err.code;
  const msg = String(err.message || "");
  const match = msg.match(/\b(404|429|503|500|502|504|400|401|403)\b/);
  return match ? Number(match[1]) : null;
}

function getShortFailureReason(status, err) {
  if (status === 503) return "Service unavailable";
  if (status === 429) return "Rate limit exceeded";
  if (status === 404) return "Model not found";
  if (/timed out/i.test(String(err?.message || ""))) return "Request timed out";
  return "Request failed";
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGeminiWithRetry({
  primaryModel = getModel(),
  fallbackModel = getFallbackModel(),
  callModel,
  sleep = sleepMs,
  now = () => Date.now(),
  totalBudgetMs = TOTAL_RETRY_BUDGET_MS,
  perAttemptTimeoutMs = LLM_TIMEOUT_MS,
}) {
  if (!primaryModel) {
    throw new Error("GEMINI_MODEL is not set.");
  }

  const deadline = now() + totalBudgetMs;
  const remaining = () => deadline - now();
  let lastError = null;
  let lastStatus = null;

  const tryOnce = async (model) => {
    const budgetLeft = remaining();
    if (budgetLeft <= 0) {
      const budgetErr = new Error("Total retry time budget exceeded");
      budgetErr.httpStatus = lastStatus;
      throw budgetErr;
    }
    return await withTimeout(callModel(model), Math.min(perAttemptTimeoutMs, budgetLeft));
  };

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await tryOnce(primaryModel);
    } catch (err) {
      const attemptStatus = extractHttpStatus(err);
      lastStatus = attemptStatus ?? lastStatus;
      lastError = err;
      console.warn(
        `Gemini attempt failed (status: ${attemptStatus ?? "unknown"}): ${getShortFailureReason(attemptStatus, err)}`
      );

      const isBusy = attemptStatus === 503 || attemptStatus === 429;
      if (!isBusy || attempt >= RETRY_DELAYS_MS.length) {
        break;
      }

      const waitMs = RETRY_DELAYS_MS[attempt];
      if (remaining() <= waitMs + 50) {
        break;
      }
      await sleep(waitMs);
    }
  }

  const canFallback =
    (lastStatus === 503 || lastStatus === 429 || lastStatus === 404) &&
    fallbackModel &&
    fallbackModel !== primaryModel &&
    remaining() > 50;

  if (canFallback) {
    try {
      return await tryOnce(fallbackModel);
    } catch (err) {
      const attemptStatus = extractHttpStatus(err);
      lastStatus = attemptStatus ?? lastStatus;
      lastError = err;
      console.warn(
        `Gemini fallback failed (status: ${attemptStatus ?? "unknown"}): ${getShortFailureReason(attemptStatus, err)}`
      );
    }
  }

  const finalError = lastError || new Error("Gemini request failed");
  finalError.httpStatus = lastStatus;
  finalError.aiBusy = lastStatus === 503 || lastStatus === 429;
  throw finalError;
}

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    confirmed: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: ["deliverables", "features", "constraints", "dates", "responsibilities"],
          },
          summary: { type: Type.STRING },
          quote: { type: Type.STRING },
        },
        required: ["category", "summary", "quote"],
      },
    },
    unclear: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: ["deliverables", "features", "constraints", "dates", "responsibilities"],
          },
          summary: { type: Type.STRING },
          quote: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["category", "summary", "quote", "reason"],
      },
    },
    vagueTerms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          quote: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["term", "quote", "reason"],
      },
    },
    conflicts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          quotes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["title", "description", "quotes"],
      },
    },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          decisionId: {
            type: Type.STRING,
            enum: [
              "pages_scope",
              "content_owner",
              "feature_workflow",
              "launch_date",
              "definition_of_done",
              "conflict",
              "budget_clarity",
              "timeline_clarity",
              "visual_style",
            ],
          },
          riskTier: {
            type: Type.STRING,
            enum: ["High risk", "Medium risk", "Low risk"],
          },
          topic: { type: Type.STRING },
          subtext: { type: Type.STRING },
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ["decisionId", "riskTier", "topic", "subtext", "question", "options"],
      },
    },
  },
  required: ["confirmed", "unclear", "vagueTerms", "conflicts", "questions"],
};

const RETRY_QUOTES_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    correctedItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          index: { type: Type.INTEGER },
          summary: { type: Type.STRING },
          quote: { type: Type.STRING },
        },
        required: ["index", "summary", "quote"],
      },
    },
  },
  required: ["correctedItems"],
};

/**
 * Tier 1: Call Gemini with strict JSON schema to extract items, vague terms,
 * conflicts, and risk-ranked questions.
 */
export async function analyzeRequestWithGemini(requestText, role = "freelancer") {
  const ai = getClient();
  const roleNote =
    role === "client"
      ? "Write questions and subtext addressed directly to the client ('you/your')."
      : "Write questions and subtext for a freelancer clarifying a client request ('the client').";

  const prompt = `You are BriefReady, a strict client requirement extraction engine.
Analyze the client request below. NEVER invent facts, numbers, dates, names, or technical assumptions.
Every "confirmed" or "unclear" item MUST include an EXACT verbatim substring copied character-for-character from the client request in "quote".
Every number, date, or proper name in "summary" MUST also appear verbatim in its "quote".
Use generic lowercase nouns in summaries (e.g. "Deliverable: website for a small bakery", "Feature: menu and ordering", "Client provides: photos").
Separate vague terms (e.g. modern, simple, ASAP, soon, cheap, flexible, fast, clean, nice) into "unclear" and "vagueTerms" — never guess their meaning.
Detect contradictions in "conflicts" (e.g. "simple" vs ordering/chat/payments, "flexible" budget vs "keep it cheap").
Generate clarification questions with 3 tap-to-answer options each, prioritized by rework risk (missing scope/pages, content owner, feature workflow, exact deadline, definition of done first; visual style last).
${roleNote}

CLIENT REQUEST:
"""
${requestText}
"""`;

  const model = getModel();
  if (!model) {
    throw new Error("GEMINI_MODEL is not set.");
  }

  const response = await callGeminiWithRetry({
    primaryModel: model,
    fallbackModel: getFallbackModel(),
    callModel: (targetModel) =>
      ai.models.generateContent({
        model: targetModel,
        contents: prompt,
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: ANALYSIS_SCHEMA,
        },
      }),
  });

  return JSON.parse(response.text);
}

/**
 * Fallback 1 (Retry once): Only sends failed items back to Gemini asking for exact verbatim quotes.
 */
export async function retryFailedQuotesWithGemini(requestText, failedItems) {
  const ai = getClient();
  const numbered = failedItems.map((item, idx) => ({
    index: idx,
    summary: item.summary,
    previousQuote: item.quote,
    issue: item.failureReason,
  }));

  const prompt = `Some extracted items failed deterministic quote verification because their "quote" was not an exact verbatim substring of the original request or introduced numbers/dates/names not in the quote.
For each item below, copy the EXACT verbatim substring from the ORIGINAL REQUEST into "quote", and ensure "summary" contains NO numbers, dates, or proper names that are missing from "quote". If no exact quote supports the item, set "quote" to "".

ORIGINAL REQUEST:
"""
${requestText}
"""

FAILED ITEMS:
${JSON.stringify(numbered, null, 2)}`;

  const model = getModel();
  if (!model) {
    throw new Error("GEMINI_MODEL is not set.");
  }

  const response = await withTimeout(
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: RETRY_QUOTES_SCHEMA,
      },
    })
  );

  const parsed = JSON.parse(response.text);
  return parsed.correctedItems || [];
}

/**
 * Generates a concise follow-up question when a custom user answer is still vague.
 */
export async function generateFollowupQuestion({ question, userAnswer, role }) {
  const fallbackFollowup =
    role === "client"
      ? `Your answer ("${userAnswer}") is still a bit open-ended. Could you share a specific number, date, or concrete example for: ${question}?`
      : `That note ("${userAnswer}") is still a bit vague. Can you specify an exact number, date, or concrete rule so we can avoid guesswork?`;

  if (!isLlmConfigured()) {
    return fallbackFollowup;
  }

  try {
    const model = getModel();
    if (!model) return fallbackFollowup;
    const ai = getClient();
    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: `Role: ${role}. Original question: "${question}". User's custom answer: "${userAnswer}".
The answer is still vague. Write ONE concise follow-up question (max 25 words) asking for a concrete number, date, or specific workflow choice.`,
        config: { temperature: 0.2 },
      }),
      10000
    );
    return (response.text || "").trim() || fallbackFollowup;
  } catch {
    return fallbackFollowup;
  }
}

export const FIXED_OVERVIEW_SENTENCE =
  "This summary sets out what you have told us in your request, and the points we would like to agree with you before work begins.";

const COMMON_OVERVIEW_WORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
  "will", "would", "can", "could", "should", "may", "might", "have", "has", "had",
  "do", "does", "did", "website", "site", "client", "clients", "project", "projects",
  "request", "requests", "summary", "scope", "overview", "details", "points", "point",
  "items", "item", "work", "begins", "begin", "start", "starts", "confirm", "confirmed",
  "confirming", "confirmation", "clarify", "clarified", "clarification", "agree", "agreed",
  "agreement", "review", "reviewed", "need", "needs", "needed", "want", "wants",
  "asked", "requested", "stated", "mentioned", "shared", "outlined", "set", "sets",
  "out", "below", "above", "before", "next", "steps", "following", "provide", "provides",
  "provided", "send", "include", "includes", "including", "included", "feature", "features",
  "deliverable", "deliverables", "open", "pending", "remaining", "help", "support",
  "you", "your", "yours", "we", "us", "our", "ours", "they", "them", "their",
  "this", "that", "these", "those", "it", "its", "i", "me", "my", "here", "there",
  "what", "which", "who", "when", "where", "how", "all", "some", "any", "each",
  "more", "both", "such", "only", "also", "based", "strictly", "clear", "clearly",
  "in", "on", "at", "to", "for", "of", "with", "from", "by", "as", "into", "about",
  "around", "between", "through", "during", "until", "while", "and", "or", "but",
  "so", "if", "than", "not", "no", "like", "then", "now", "well", "ready",
]);

const VAGUE_PROPOSAL_ANSWER_WORDS = new Set([
  "modern", "simple", "asap", "soon", "cheap", "quickly", "fast",
  "nice", "clean", "flexible", "maybe", "tbd", "later", "whatever",
  "normal", "standard", "good", "fine", "idk", "unsure",
]);

const VAGUE_PROPOSAL_PHRASE_REGEX =
  /\b(?:i\s+don'?t\s+know|i\s+do\s+not\s+know|don'?t\s+know|dont\s+know|not\s+sure|no\s+idea|can'?t\s+say|hard\s+to\s+say|to\s+be\s+confirmed|to\s+be\s+decided)\b/i;

const PLACEHOLDER_OPTION_TEXT_REGEX = /(?:write[\s\S]*\bbelow\b|write your own answer)/i;

/**
 * Checks AI-generated Overview text in code: any content word or number not found
 * in confirmed items/quotes (outside COMMON_OVERVIEW_WORDS) is flagged.
 */
export function validateOverviewText(overviewText, confirmedItems = []) {
  if (!overviewText || typeof overviewText !== "string") {
    return { valid: false, flaggedWords: ["empty"], flaggedNumbers: [] };
  }
  const trimmed = overviewText.trim();
  if (!trimmed || /[*#_`]/.test(trimmed) || /^\s*[-*]\s+/m.test(trimmed)) {
    return { valid: false, flaggedWords: ["formatting"], flaggedNumbers: [] };
  }

  const confirmedCorpus = confirmedItems
    .map((item) => `${item.summary || ""} ${item.quote || ""}`)
    .join(" ")
    .toLowerCase();

  const confirmedTokens = new Set();
  for (const tok of confirmedCorpus.match(/[a-z0-9'-]+/g) || []) {
    confirmedTokens.add(tok);
    if (tok.length > 4 && tok.endsWith("es")) confirmedTokens.add(tok.slice(0, -2));
    if (tok.length > 3 && tok.endsWith("s")) confirmedTokens.add(tok.slice(0, -1));
  }

  const confirmedNumbers = new Set(confirmedCorpus.match(/\d+(?:[.,]\d+)?/g) || []);
  const flaggedNumbers = [];
  for (const num of trimmed.match(/\d+(?:[.,]\d+)?/g) || []) {
    if (!confirmedNumbers.has(num.toLowerCase())) {
      flaggedNumbers.push(num);
    }
  }

  const flaggedWords = [];
  for (const rawWord of trimmed.match(/[A-Za-z][A-Za-z'-]*/g) || []) {
    const lower = rawWord.toLowerCase().replace(/'s$/, "");
    if (!lower || COMMON_OVERVIEW_WORDS.has(lower)) continue;
    if (confirmedTokens.has(lower)) continue;
    if (lower.length > 4 && lower.endsWith("es") && confirmedTokens.has(lower.slice(0, -2))) continue;
    if (lower.length > 3 && lower.endsWith("s") && confirmedTokens.has(lower.slice(0, -1))) continue;
    flaggedWords.push(rawWord);
  }

  return {
    valid: flaggedWords.length === 0 && flaggedNumbers.length === 0,
    flaggedWords,
    flaggedNumbers,
  };
}

/**
 * Generates a clean, client-ready plain-text proposal built in code from verified items
 * and fixed templates. AI is used ONLY for the 2-3 sentence Overview when configured
 * and passes strict content-word checking.
 */
export async function generateProposalDraft({
  confirmedItems = [],
  userAdditions = [],
  checklist = [],
  vagueTerms = [],
  questions = [],
  role = "freelancer",
  template = "formal_sow",
}) {
  const normalizedTemplate = ["formal_sow", "client_email", "executive_brief"].includes(template)
    ? template
    : "formal_sow";

  let overviewText = FIXED_OVERVIEW_SENTENCE;

  if (isLlmConfigured() && confirmedItems.length > 0) {
    try {
      const model = getModel();
      const ai = getClient();
      const isFreelancer = role === "freelancer";
      const prompt = `Write ONLY 2 to 3 short plain-text sentences for the Overview section of a project scope summary.
STRICT RULES:
1. Use ONLY words and meanings from the CONFIRMED ITEMS and QUOTES below.
2. Add NO features, technologies, tools, integrations, prices, dates, timelines, or promises (for example, do not expand "payments" into "payment processing integration").
3. Plain text only: no markdown (*, #, _, backticks), no bullet points, no emojis.
4. Perspective: ${isFreelancer ? "Addressing the client ('you/your' and 'us/we')." : "First-person client request ('I/my')."}

CONFIRMED ITEMS:
${JSON.stringify(confirmedItems.map((c) => ({ summary: c.summary, quote: c.quote })), null, 2)}`;

      const response = await callGeminiWithRetry({
        primaryModel: model,
        fallbackModel: getFallbackModel(),
        callModel: (targetModel) =>
          ai.models.generateContent({
            model: targetModel,
            contents: prompt,
            config: { temperature: 0.1 },
          }),
      });
      const candidate = (response.text || "").replace(/\s+/g, " ").trim();
      const check = validateOverviewText(candidate, confirmedItems);
      if (check.valid) {
        overviewText = candidate;
      }
    } catch {
      overviewText = FIXED_OVERVIEW_SENTENCE;
    }
  }

  return buildDeterministicProposal({
    confirmedItems,
    userAdditions,
    checklist,
    vagueTerms,
    questions,
    overviewText,
    role,
    template: normalizedTemplate,
  });
}

function stripCategoryPrefix(text = "") {
  return String(text)
    .replace(/^(?:deliverables?|features?|constraints?|dates?|responsibilities|scope|target\s+date|budget|client\s+provides)\s*:\s*/i, "")
    .trim();
}

function stripPlainSymbols(text = "") {
  return String(text)
    .replace(/[*#_`]/g, "")
    .replace(/^\s*-\s+/gm, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function joinWithCommasAndAnd(items = []) {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function getShortSubject(confirmedItems = []) {
  const deliverable = confirmedItems.find((c) => c.category === "deliverables") || confirmedItems[0];
  if (!deliverable) return "Your project";
  const cleaned = stripPlainSymbols(stripCategoryPrefix(deliverable.summary || deliverable.quote || ""))
    .replace(/^(?:a|an|the)\s+/i, "")
    .trim();
  if (!cleaned) return "Your project";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function buildScopeParagraph(confirmedItems = [], isFreelancer = true) {
  const deliverables = confirmedItems
    .filter((c) => c.category === "deliverables")
    .map((c) => stripPlainSymbols(stripCategoryPrefix(c.summary || c.quote)).replace(/^(?:a|an)\s+/i, ""))
    .filter(Boolean);

  const featureParts = [];
  const seenFeatures = new Set();
  for (const item of confirmedItems.filter((c) => c.category === "features")) {
    const raw = stripPlainSymbols(stripCategoryPrefix(item.summary || item.quote));
    for (const part of raw.split(/,\s*|\s+and\s+/i)) {
      const clean = part.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seenFeatures.has(key)) {
        seenFeatures.add(key);
        featureParts.push(clean);
      }
    }
  }

  const extraClauses = [];
  for (const item of confirmedItems.filter((c) => c.category === "constraints" || c.category === "dates")) {
    const quote = stripPlainSymbols(item.quote || "");
    const summary = stripPlainSymbols(stripCategoryPrefix(item.summary || ""));
    if (/^(?:for|by|on|before|under|within|up\s+to)\s+/i.test(quote)) {
      extraClauses.push(quote);
    } else if (summary) {
      extraClauses.push(summary);
    } else if (quote) {
      extraClauses.push(quote);
    }
  }

  let base = "";
  if (deliverables.length > 0) {
    const delivText = joinWithCommasAndAnd(deliverables);
    base = isFreelancer ? `A ${delivText}` : `I am requesting a ${delivText}`;
    if (featureParts.length > 0) {
      base += `, including ${joinWithCommasAndAnd(featureParts)}`;
    }
  } else if (featureParts.length > 0) {
    base = isFreelancer
      ? `Features including ${joinWithCommasAndAnd(featureParts)}`
      : `I am requesting ${joinWithCommasAndAnd(featureParts)}`;
  }

  if (!base && extraClauses.length === 0) {
    return isFreelancer
      ? "No specific deliverables or features were confirmed in your message yet."
      : "I have not confirmed specific deliverables or features yet.";
  }

  if (extraClauses.length > 0) {
    const allPrepositional = extraClauses.every((c) => /^(?:for|by|on|before|under|within|up\s+to)\s+/i.test(c));
    if (base) {
      base += allPrepositional ? ` ${extraClauses.join(" ")}` : `, with ${joinWithCommasAndAnd(extraClauses)}`;
    } else {
      base = extraClauses.join(" ");
    }
  }

  return base.endsWith(".") ? base : `${base}.`;
}

function buildResponsibilitiesParagraph(confirmedItems = [], isFreelancer = true) {
  const resps = confirmedItems.filter((c) => c.category === "responsibilities");
  if (resps.length === 0) return "";

  const sentences = resps
    .map((item) => {
      const quote = stripPlainSymbols(item.quote || "");
      const summary = stripPlainSymbols(stripCategoryPrefix(item.summary || ""));
      let line = "";
      if (/^(?:i'll|i will|we'll|we will)\s+/i.test(quote)) {
        line = quote.replace(/^(?:i'll|i will|we'll|we will)\s+/i, isFreelancer ? "You will " : "I will ");
      } else if (summary) {
        line = isFreelancer ? `You will provide ${summary}` : `I will provide ${summary}`;
      } else if (quote) {
        line = quote;
      }
      if (!line) return "";
      return line.endsWith(".") ? line : `${line}.`;
    })
    .filter(Boolean);

  return sentences.join(" ");
}

function getValidPlainSuggestion(addition) {
  if (!addition || addition.isVague || addition.status === "To be confirmed") return "";
  const raw = typeof addition.answer === "string" ? addition.answer.trim() : "";
  if (!raw || PLACEHOLDER_OPTION_TEXT_REGEX.test(raw)) return "";
  const { plainChoice } = stripOptionParentheticals(raw);
  const clean = stripPlainSymbols(plainChoice || raw);
  if (!clean) return "";
  if (VAGUE_PROPOSAL_ANSWER_WORDS.has(clean.toLowerCase()) || VAGUE_PROPOSAL_PHRASE_REGEX.test(clean)) {
    return "";
  }
  return clean;
}

function getPlainMissingQuestion(check, isFreelancer) {
  const id = check?.id;
  if (id === "pages_scope") {
    return isFreelancer ? "How many pages do you need on the website?" : "How many pages will the website need?";
  }
  if (id === "content_owner") {
    return /menu/i.test(check.title || "")
      ? "Who will write the menu text and website copy?"
      : "Who will write the website text and supply remaining content?";
  }
  if (id === "feature_workflow") {
    return /order/i.test(check.title || "")
      ? isFreelancer
        ? "How should ordering, chat, and payments work?"
        : "How should ordering, chat, and payments work for my customers?"
      : "How should the requested features work?";
  }
  if (id === "launch_date") {
    return isFreelancer ? "What is your target launch date?" : "What is the target launch date?";
  }
  if (id === "definition_of_done") {
    return isFreelancer
      ? "What needs to happen for you to consider the project finished?"
      : "What needs to happen for us to consider the project finished?";
  }
  return `Could you confirm ${String(check?.title || "this detail").toLowerCase()}?`;
}

function buildPointsToConfirm({
  checklist = [],
  userAdditions = [],
  vagueTerms = [],
  isFreelancer = true,
}) {
  const validSuggestionsByDecision = new Map();
  const extraSuggestions = [];
  const checklistIds = new Set((checklist || []).map((c) => c.id));

  for (const add of userAdditions || []) {
    const plain = getValidPlainSuggestion(add);
    if (!plain) continue;
    if (add.decisionId && checklistIds.has(add.decisionId)) {
      validSuggestionsByDecision.set(add.decisionId, plain);
    } else {
      extraSuggestions.push({ ...add, plainAnswer: plain });
    }
  }

  const points = [];
  for (const check of checklist || []) {
    if (check.status === "Confirmed") continue;
    const baseQuestion = getPlainMissingQuestion(check, isFreelancer);
    const suggestion =
      validSuggestionsByDecision.get(check.id) ||
      getValidPlainSuggestion({ answer: check.userAnswer });

    if (suggestion) {
      points.push(
        isFreelancer
          ? `${baseQuestion} We suggest ${suggestion}. Could you confirm?`
          : `${baseQuestion} My note: ${suggestion}.`
      );
    } else {
      points.push(baseQuestion);
    }
  }

  for (const extra of extraSuggestions) {
    const topicLabel =
      extra.decisionId === "conflict"
        ? "Regarding scope and budget priorities"
        : extra.decisionId === "visual_style"
        ? "Regarding visual direction"
        : stripPlainSymbols(extra.topic || "Additional detail");
    points.push(
      isFreelancer
        ? `${topicLabel}: We suggest ${extra.plainAnswer}. Could you confirm?`
        : `${topicLabel}: My note: ${extra.plainAnswer}.`
    );
  }

  const uniqueVague = [];
  const seenVague = new Set();
  for (const vt of vagueTerms || []) {
    const term = stripPlainSymbols(vt?.term || vt?.quote || "");
    if (!term) continue;
    const key = term.toLowerCase();
    if (!seenVague.has(key)) {
      seenVague.add(key);
      uniqueVague.push(term);
    }
  }

  if (uniqueVague.length > 0) {
    const quotedList = uniqueVague.map((t) => `"${t}"`).join(", ");
    points.push(
      isFreelancer
        ? `Your message mentions ${quotedList}. Could you share examples or limits so we agree what these mean for this project?`
        : `My message mentions ${quotedList}. I can share examples or limits so we agree what these mean for this project.`
    );
  }

  return points.map(stripPlainSymbols).filter(Boolean);
}

export function buildDeterministicProposal({
  confirmedItems = [],
  userAdditions = [],
  checklist = [],
  openItems = null,
  vagueTerms = [],
  questions = [],
  overviewText = FIXED_OVERVIEW_SENTENCE,
  role = "freelancer",
  template = "formal_sow",
}) {
  const isFreelancer = role === "freelancer";
  const effectiveChecklist =
    checklist && checklist.length > 0
      ? checklist
      : (openItems || []).map((o, idx) => ({ id: o.id || `open-${idx}`, title: o.title, status: "Missing" }));

  const subject = getShortSubject(confirmedItems);
  const scopeParagraph = buildScopeParagraph(confirmedItems, isFreelancer);
  const respParagraph = buildResponsibilitiesParagraph(confirmedItems, isFreelancer);
  const points = buildPointsToConfirm({
    checklist: effectiveChecklist,
    userAdditions,
    vagueTerms,
    questions,
    isFreelancer,
  });

  if (template === "client_email") {
    return buildClientEmailTemplate({
      subject,
      scopeParagraph,
      respParagraph,
      points,
      isFreelancer,
    });
  }
  if (template === "executive_brief") {
    return buildExecutiveBriefTemplate({
      subject,
      overviewText,
      scopeParagraph,
      respParagraph,
      points,
      isFreelancer,
    });
  }
  return buildFormalSowTemplate({
    subject,
    overviewText,
    scopeParagraph,
    respParagraph,
    points,
    isFreelancer,
  });
}

function buildFormalSowTemplate({
  subject,
  overviewText,
  scopeParagraph,
  respParagraph,
  points,
  isFreelancer,
}) {
  const lines = [];
  lines.push(`Project Scope Summary: ${subject}`);
  if (isFreelancer) {
    lines.push("Prepared for: [Client name]");
  }
  lines.push("Prepared by: [Your name]");
  lines.push("Date: [Date]");
  lines.push("");

  let sec = 1;
  lines.push(`${sec++}. Overview`);
  lines.push(stripPlainSymbols(overviewText) || FIXED_OVERVIEW_SENTENCE);
  lines.push("");

  lines.push(`${sec++}. ${isFreelancer ? "What you have asked for" : "What I am requesting"}`);
  lines.push(scopeParagraph);
  lines.push("");

  if (respParagraph) {
    lines.push(`${sec++}. ${isFreelancer ? "What you will provide" : "What I will provide"}`);
    lines.push(respParagraph);
    lines.push("");
  }

  if (points.length > 0) {
    lines.push(`${sec++}. Points to confirm before we start`);
    points.forEach((pt, idx) => {
      lines.push(`${idx + 1}. ${pt}`);
    });
    lines.push("");
  }

  lines.push(`${sec++}. Next steps`);
  lines.push(
    isFreelancer
      ? points.length > 0
        ? "Please reply with your answers to the points above. Once they are confirmed, we will send you the final scope for your approval."
        : "Please reply to confirm this scope so we can proceed."
      : "Please review the points above and let me know your thoughts so we can finalize the scope together."
  );
  lines.push("");
  lines.push("Kind regards,");
  lines.push("[Your name]");
  return lines.join("\n");
}

function buildClientEmailTemplate({
  subject,
  scopeParagraph,
  respParagraph,
  points,
  isFreelancer,
}) {
  const lines = [];
  lines.push(`Subject: Project scope summary for ${subject.toLowerCase()}`);
  lines.push("");
  lines.push(isFreelancer ? "Hello [Client name]," : "Hello,");
  lines.push("");

  const understoodText = respParagraph ? `${scopeParagraph} ${respParagraph}` : scopeParagraph;
  lines.push(
    isFreelancer
      ? `Thank you for your message. Here is what we understood from your request: ${understoodText}`
      : `Here is a summary of my project request: ${understoodText}`
  );
  lines.push("");

  lines.push(
    isFreelancer
      ? "Before we begin, we would like to confirm the points below so we are fully aligned."
      : "Before we begin, I would like to confirm the points below so everything is clear."
  );

  if (points.length > 0) {
    lines.push("");
    points.forEach((pt, idx) => {
      lines.push(`${idx + 1}. ${pt}`);
    });
  }

  lines.push("");
  lines.push(
    isFreelancer
      ? "Please reply with your answers to the points above. Once they are confirmed, we will send you the final scope for your approval."
      : "Please let me know your thoughts on the points above so we can finalize the scope together."
  );
  lines.push("");
  lines.push("Kind regards,");
  lines.push("[Your name]");
  return lines.join("\n");
}

function buildExecutiveBriefTemplate({
  subject,
  overviewText,
  scopeParagraph,
  respParagraph,
  points,
  isFreelancer,
}) {
  const lines = [];
  lines.push(`Project Scope Summary: ${subject}`);
  if (isFreelancer) {
    lines.push("Prepared for: [Client name]");
  }
  lines.push("Prepared by: [Your name]");
  lines.push("Date: [Date]");
  lines.push("");

  lines.push("1. Objective");
  lines.push(stripPlainSymbols(overviewText) || FIXED_OVERVIEW_SENTENCE);
  lines.push("");

  lines.push("2. Scope");
  lines.push(respParagraph ? `${scopeParagraph} ${respParagraph}` : scopeParagraph);

  if (points.length > 0) {
    lines.push("");
    lines.push("3. Open points");
    points.forEach((pt, idx) => {
      lines.push(`${idx + 1}. ${pt}`);
    });
  }

  return lines.join("\n");
}
