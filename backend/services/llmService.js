import { GoogleGenAI, Type } from "@google/genai";

const DEFAULT_MODEL = "gemini-2.5-flash";
const LLM_TIMEOUT_MS = 18000;

export function isLlmConfigured() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() && key.trim() !== "your_key_here");
}

function getClient() {
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

function getModel() {
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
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

  const response = await withTimeout(
    ai.models.generateContent({
      model: getModel(),
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: ANALYSIS_SCHEMA,
      },
    })
  );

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

  const response = await withTimeout(
    ai.models.generateContent({
      model: getModel(),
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
    const ai = getClient();
    const response = await withTimeout(
      ai.models.generateContent({
        model: getModel(),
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

/**
 * Generates a formal proposal strictly from confirmed details and clearly separated user additions.
 * Supports templates: "formal_sow" | "client_email" | "executive_brief".
 */
export async function generateProposalDraft({
  confirmedItems = [],
  userAdditions = [],
  checklist = [],
  role = "freelancer",
  template = "formal_sow",
}) {
  const openItems = (checklist || []).filter((c) => c.status === "Missing");
  const isFreelancer = role === "freelancer";
  const normalizedTemplate = ["formal_sow", "client_email", "executive_brief"].includes(template)
    ? template
    : "formal_sow";

  const templateInstructions = {
    formal_sow:
      'Format as a structured Scope of Work with numbered sections: "1. Overview", "2. Confirmed Scope", "3. Pending Client Confirmation" (or "Client Clarifications"), "4. Open Decisions Before Kickoff", and "5. Next Steps".',
    client_email:
      'Format as a concise, ready-to-send email with a "Subject:" line, friendly greeting, short bulleted confirmed scope, clearly separated proposed clarifications/open questions, and a polite sign-off.',
    executive_brief:
      'Format as a tight, scannable one-page Executive Brief with short sections: "Objective", "Confirmed Scope", "Clarifications Pending Confirmation", "Open Blockers", and "Next Action".',
  }[normalizedTemplate];

  if (isLlmConfigured()) {
    try {
      const ai = getClient();
      const prompt = `Draft a concise, professional project proposal based STRICTLY on the verified facts below.
PATTERN / FORMAT:
${templateInstructions}

CRITICAL RULES:
1. Do NOT invent any dates, prices, currency amounts, page counts, revision counts, guarantees, or proper names that do not appear in CONFIRMED ITEMS.
2. Any item in USER ADDITIONS MUST be placed in a separate section titled "${
        isFreelancer
          ? "Pending Client Confirmation (Proposed Clarifications)"
          : "Client Clarifications (Added During Review)"
      }" and NEVER presented as an already-agreed requirement from the original request.
3. List any remaining open items from OPEN CHECKLIST ITEMS as "To be confirmed before kickoff".
4. Tone: ${isFreelancer ? "Freelancer sending a clear, grounded proposal to a client." : "Client summary ready to share with a freelancer."}

CONFIRMED ITEMS:
${JSON.stringify(confirmedItems.map((c) => ({ summary: c.summary, quote: c.quote })), null, 2)}

USER ADDITIONS:
${JSON.stringify(userAdditions.map((u) => ({ topic: u.topic, answer: u.answer, status: u.status })), null, 2)}

OPEN CHECKLIST ITEMS:
${JSON.stringify(openItems.map((o) => o.title), null, 2)}`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: getModel(),
          contents: prompt,
          config: { temperature: 0.1 },
        })
      );
      const text = (response.text || "").trim();
      if (text) return text;
    } catch {
      // Fall through to deterministic grounded proposal template
    }
  }

  return buildDeterministicProposal({
    confirmedItems,
    userAdditions,
    openItems,
    role,
    template: normalizedTemplate,
  });
}

export function buildDeterministicProposal({
  confirmedItems,
  userAdditions,
  openItems,
  role,
  template = "formal_sow",
}) {
  const isFreelancer = role === "freelancer";

  if (template === "client_email") {
    return buildClientEmailTemplate({ confirmedItems, userAdditions, openItems, isFreelancer });
  }
  if (template === "executive_brief") {
    return buildExecutiveBriefTemplate({ confirmedItems, userAdditions, openItems, isFreelancer });
  }
  return buildFormalSowTemplate({ confirmedItems, userAdditions, openItems, isFreelancer });
}

function buildFormalSowTemplate({ confirmedItems, userAdditions, openItems, isFreelancer }) {
  const lines = [];
  lines.push(
    isFreelancer
      ? "Scope of Work Proposal (Grounded in Verified Request)"
      : "Project Scope Summary (Grounded in Your Request)"
  );
  lines.push("");
  lines.push("Overview");
  lines.push(
    isFreelancer
      ? "Thank you for sharing your project request. This scope summarizes strictly what was confirmed in your original message, alongside items that still need confirmation before kickoff."
      : "This summary captures strictly what was stated in your original request, separated from clarifications added during review."
  );
  lines.push("");
  lines.push("Confirmed Scope (Verified from Original Request)");
  if (confirmedItems.length === 0) {
    lines.push("- No concrete deliverables or constraints were confirmed yet.");
  } else {
    for (const item of confirmedItems) {
      lines.push(`- ${item.summary} (Client stated: "${item.quote}")`);
    }
  }

  if (userAdditions.length > 0) {
    lines.push("");
    lines.push(
      isFreelancer
        ? "Pending Client Confirmation (Proposed Clarifications — Not in Original Request)"
        : "Added Clarifications (Not in Original Request)"
    );
    for (const add of userAdditions) {
      const badge = isFreelancer ? " [Needs client confirmation]" : " [Client clarification]";
      lines.push(`- ${add.topic}: ${add.answer}${badge}`);
    }
  }

  if (openItems.length > 0) {
    lines.push("");
    lines.push("Open Decisions (To Be Confirmed Before Kickoff)");
    for (const item of openItems) {
      lines.push(`- ${item.title}: To be confirmed`);
    }
  }

  lines.push("");
  lines.push("Agreement & Next Steps");
  lines.push(
    isFreelancer
      ? "- Please review and confirm the open decisions and proposed clarifications above so we can finalize timeline and pricing."
      : "- Share this scope summary with your freelancer to confirm open decisions, timeline, and pricing."
  );
  return lines.join("\n");
}

function buildClientEmailTemplate({ confirmedItems, userAdditions, openItems, isFreelancer }) {
  const lines = [];
  lines.push(
    isFreelancer
      ? "Subject: Project scope confirmation & quick questions before we begin"
      : "Subject: Project requirements summary & clarifications"
  );
  lines.push("");
  lines.push(isFreelancer ? "Hi there," : "Hello,");
  lines.push("");
  lines.push(
    isFreelancer
      ? "Thanks for reaching out about your project. Here is what I have confirmed from your original message:"
      : "Here is a quick summary of my project requirements based on my original message:"
  );
  if (confirmedItems.length === 0) {
    lines.push("- No concrete deliverables confirmed yet.");
  } else {
    for (const item of confirmedItems) {
      lines.push(`- ${item.summary} ("${item.quote}")`);
    }
  }

  if (userAdditions.length > 0) {
    lines.push("");
    lines.push(
      isFreelancer
        ? "Pending Client Confirmation (My suggestions, not yet agreed):"
        : "Clarifications I added during review:"
    );
    for (const add of userAdditions) {
      const badge = isFreelancer ? " [Needs client confirmation]" : " [Client clarification]";
      lines.push(`- ${add.topic}: ${add.answer}${badge}`);
    }
  }

  if (openItems.length > 0) {
    lines.push("");
    lines.push(
      isFreelancer
        ? "Could you confirm these open decisions before we lock in timeline and pricing?"
        : "Open decisions still to be finalized together:"
    );
    for (const item of openItems) {
      lines.push(`- ${item.title}: To be confirmed`);
    }
  }

  lines.push("");
  lines.push(
    isFreelancer
      ? "Once these points are confirmed, I can share a concrete schedule and quote."
      : "Let me know your thoughts on the open items above so we can align on schedule and pricing."
  );
  lines.push("");
  lines.push("Best regards,");
  return lines.join("\n");
}

function buildExecutiveBriefTemplate({ confirmedItems, userAdditions, openItems, isFreelancer }) {
  const lines = [];
  lines.push("Executive Project Brief (Verified Summary)");
  lines.push("");
  lines.push("Objective");
  lines.push(
    confirmedItems[0]
      ? `- Primary goal: ${confirmedItems[0].summary} (Quoted: "${confirmedItems[0].quote}")`
      : "- Primary goal: To be confirmed from client request."
  );
  lines.push("");
  lines.push("Confirmed Deliverables & Features");
  if (confirmedItems.length === 0) {
    lines.push("- None verified yet.");
  } else {
    for (const item of confirmedItems) {
      lines.push(`- ${item.summary} [Verified quote: "${item.quote}"]`);
    }
  }

  if (userAdditions.length > 0) {
    lines.push("");
    lines.push(
      isFreelancer
        ? "Pending Client Confirmation (User Additions)"
        : "Client Clarifications (Added During Review)"
    );
    for (const add of userAdditions) {
      const badge = isFreelancer ? " [Needs client confirmation]" : " [Client clarification]";
      lines.push(`- ${add.topic}: ${add.answer}${badge}`);
    }
  }

  lines.push("");
  lines.push("Open Blockers");
  if (openItems.length === 0) {
    lines.push("- No open blockers remaining.");
  } else {
    for (const item of openItems) {
      lines.push(`- ${item.title}: To be confirmed`);
    }
  }

  lines.push("");
  lines.push("Next Action");
  lines.push(
    isFreelancer
      ? "- Confirm open blockers and pending clarifications with the client prior to quoting."
      : "- Review open blockers with your freelancer before kickoff."
  );
  return lines.join("\n");
}
