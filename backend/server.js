import "dotenv/config";
import express from "express";
import cors from "cors";
import { verifyExtractedItems, findNormalizedSubstring } from "./engine/verifier.js";
import { evaluateMandatoryChecklist } from "./engine/checklist.js";
import { calculateReadinessScore, rankQuestionsByRisk } from "./engine/scoring.js";
import { checkAndCleanProposal } from "./engine/proposalChecker.js";
import { runBasicFallbackAnalysis } from "./engine/basicFallback.js";
import {
  isLlmConfigured,
  extractHttpStatus,
  analyzeRequestWithGemini,
  retryFailedQuotesWithGemini,
  generateFollowupQuestion,
  generateProposalDraft,
} from "./services/llmService.js";

const app = express();
const PORT = process.env.PORT || 5000;
const MAX_REQUEST_CHARS = 4000;

const VAGUE_ANSWER_WORDS = new Set([
  "modern", "simple", "asap", "soon", "cheap", "quickly", "fast",
  "nice", "clean", "flexible", "maybe", "tbd", "later", "whatever",
  "normal", "standard", "good", "fine", "idk", "unsure"
]);

const VAGUE_ANSWER_PHRASE_REGEX =
  /\b(?:i\s+don'?t\s+know|i\s+do\s+not\s+know|don'?t\s+know|dont\s+know|not\s+sure|no\s+idea|can'?t\s+say|hard\s+to\s+say|to\s+be\s+confirmed|to\s+be\s+decided)\b/i;

const PLACEHOLDER_OPTION_REGEX = /(?:write[\s\S]*\bbelow\b|write your own answer)/i;

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
        callback(null, true);
      } else {
        callback(null, true); // Allow Render/Vercel preview origins cleanly for hackathon demo
      }
    },
  })
);
app.use(express.json({ limit: "256kb" }));

// Simple in-memory sliding-window rate limiter (stateless w.r.t request text — never stores prompts)
const rateBucket = new Map();
function rateLimit(req, res, next) {
  const ip = req.ip || "local";
  const now = Date.now();
  const windowMs = 60_000;
  const maxReq = 60;
  const entry = rateBucket.get(ip) || [];
  const recent = entry.filter((t) => now - t < windowMs);
  if (recent.length >= maxReq) {
    return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  }
  recent.push(now);
  rateBucket.set(ip, recent);
  next();
}

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    llmConfigured: isLlmConfigured(),
  });
});

/**
 * POST /api/analyze
 * 3-Tier Verification Fallback Pipeline:
 * 1. Gemini structured JSON extraction
 * 2. Deterministic verifier.js
 * 3. Fallback 1: Retry failed quotes once with Gemini
 * 4. Fallback 2: Mark unverified items as "Needs review" with closest snippet
 * 5. Fallback 3: Rule-based basicFallback.js if LLM missing/fails/times out
 */
app.post("/api/analyze", rateLimit, async (req, res) => {
  try {
    const { requestText, role = "freelancer" } = req.body || {};

    if (typeof requestText !== "string" || !requestText.trim()) {
      return res.status(400).json({ error: "requestText is required and must be a non-empty string." });
    }
    if (requestText.length > MAX_REQUEST_CHARS) {
      return res.status(400).json({
        error: `Request exceeds the ${MAX_REQUEST_CHARS} character limit (${requestText.length} chars).`,
      });
    }
    const normalizedRole = role === "client" ? "client" : "freelancer";

    // Fallback 3 immediate path when API key is not configured
    if (!isLlmConfigured()) {
      const basicResult = runBasicFallbackAnalysis(requestText, normalizedRole);
      return res.json(basicResult);
    }

    try {
      // Tier 1: Gemini extraction
      const aiResult = await analyzeRequestWithGemini(requestText, normalizedRole);

      // Tier 2: Deterministic verification on Confirmed & Unclear
      let { verifiedItems: confirmed, failedItems: failedConfirmed } = verifyExtractedItems(
        requestText,
        (aiResult.confirmed || []).map((item, idx) => ({ id: `conf-${idx + 1}`, ...item })),
        "Confirmed"
      );

      // Fallback 1: Retry once if any confirmed quotes failed verification
      if (failedConfirmed.length > 0) {
        try {
          const retried = await retryFailedQuotesWithGemini(requestText, failedConfirmed);
          const patched = failedConfirmed.map((orig, idx) => {
            const fix = retried.find((r) => r.index === idx);
            return fix
              ? { ...orig, summary: fix.summary || orig.summary, quote: fix.quote || "" }
              : orig;
          });
          const recheck = verifyExtractedItems(requestText, patched, "Confirmed");
          confirmed = [...confirmed, ...recheck.verifiedItems];
          failedConfirmed = recheck.failedItems;
        } catch {
          // Keep failedConfirmed for Fallback 2 ("Needs review")
        }
      }

      // Fallback 2: Anything still failing stays "Needs review", never "Confirmed"
      const needsReview = failedConfirmed.map((item, idx) => ({
        ...item,
        id: item.id || `review-${idx + 1}`,
        status: "Needs review",
      }));

      // Verify Unclear items
      const { verifiedItems: unclear } = verifyExtractedItems(
        requestText,
        (aiResult.unclear || []).map((item, idx) => ({ id: `unclear-${idx + 1}`, ...item })),
        "Unclear"
      );

      // Verify Vague term offsets
      const vagueTerms = [];
      for (const vt of aiResult.vagueTerms || []) {
        const sub = findNormalizedSubstring(requestText, vt.quote || vt.term);
        if (sub.matched) {
          vagueTerms.push({
            id: `vague-${vagueTerms.length + 1}`,
            term: sub.exactSlice,
            quote: sub.exactSlice,
            startIndex: sub.startIndex,
            endIndex: sub.endIndex,
            reason: vt.reason || "Vague wording needs clarification.",
          });
        }
      }

      // Deterministic 5 mandatory missing-decision checks
      const mandatoryChecklist = evaluateMandatoryChecklist({
        requestText,
        confirmedItems: confirmed,
        userAdditions: [],
      });
      const missing = mandatoryChecklist.filter((c) => c.status === "Missing");

      const conflicts = (aiResult.conflicts || []).map((c, idx) => ({
        id: `conflict-${idx + 1}`,
        title: c.title || "Potential conflict",
        description: c.description || "",
        quotes: Array.isArray(c.quotes) ? c.quotes : [],
      }));

      // Deterministic score & risk ranking
      const { readinessScore, breakdown } = calculateReadinessScore({
        confirmedItems: confirmed,
        mandatoryChecklist,
        unclearItems: unclear,
        conflicts,
        userAdditions: [],
      });

      const rankedQuestions = rankQuestionsByRisk(
        (aiResult.questions || []).map((q, idx) => ({
          id: `q-${idx + 1}`,
          ...q,
        }))
      );

      return res.json({
        confirmed,
        needsReview,
        unclear,
        missing,
        mandatoryChecklist,
        vagueTerms,
        conflicts,
        readinessScore,
        scoreBreakdown: breakdown,
        questions: rankedQuestions,
        mode: "gemini",
        isBasicMode: false,
      });
    } catch (llmError) {
      const status = llmError?.httpStatus ?? extractHttpStatus(llmError);
      console.warn(`Gemini analysis failed (status: ${status ?? "unknown"}), falling back to Basic Mode.`);
      return res.json(buildAnalyzeFallbackResponse(requestText, normalizedRole, llmError));
    }
  } catch (err) {
    console.error("Analyze error:", err);
    return res.status(500).json({ error: "Failed to analyze request." });
  }
});

/**
 * POST /api/clarify/followup
 * Checks whether a custom user answer is still vague. Allows at most 1 follow-up round.
 */
app.post("/api/clarify/followup", rateLimit, async (req, res) => {
  try {
    const { question = "", userAnswer = "", followUpCount = 0, role = "freelancer" } = req.body || {};
    const trimmed = typeof userAnswer === "string" ? userAnswer.trim() : "";

    if (PLACEHOLDER_OPTION_REGEX.test(trimmed)) {
      return res.json({
        resolved: false,
        needsFollowUp: false,
        status: "To be confirmed",
        followUpQuestion: null,
        isVague: true,
      });
    }

    const meaningfulWords = trimmed
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.replace(/[^a-z0-9]/g, "").length > 1);

    const containsVagueWord = meaningfulWords.some((w) =>
      VAGUE_ANSWER_WORDS.has(w.replace(/[^a-z0-9]/g, ""))
    );
    const containsVaguePhrase = VAGUE_ANSWER_PHRASE_REGEX.test(trimmed);
    const isTooShort = meaningfulWords.length < 3 && !/\d/.test(trimmed);
    const isVague = !trimmed || containsVagueWord || containsVaguePhrase || isTooShort;

    if (!isVague) {
      return res.json({
        resolved: true,
        status: "Added by user",
        followUpQuestion: null,
        isVague: false,
      });
    }

    if (Number(followUpCount) >= 1) {
      return res.json({
        resolved: false,
        status: "To be confirmed",
        followUpQuestion: null,
        isVague: true,
      });
    }

    const followUpQuestion = await generateFollowupQuestion({
      question,
      userAnswer: trimmed,
      role: role === "client" ? "client" : "freelancer",
    });

    return res.json({
      resolved: false,
      needsFollowUp: true,
      status: "Needs follow-up",
      followUpQuestion,
      isVague: true,
    });
  } catch (err) {
    console.error("Followup error:", err);
    return res.status(500).json({ error: "Failed to evaluate follow-up." });
  }
});

/**
 * POST /api/recalculate
 * Deterministic recalculation of checklist & readinessScore after user answers/edits.
 */
app.post("/api/recalculate", (req, res) => {
  const {
    requestText = "",
    confirmedItems = [],
    unclearItems = [],
    conflicts = [],
    userAdditions = [],
  } = req.body || {};

  const mandatoryChecklist = evaluateMandatoryChecklist({
    requestText,
    confirmedItems,
    userAdditions,
  });
  const missing = mandatoryChecklist.filter((c) => c.status === "Missing");
  const { readinessScore, breakdown } = calculateReadinessScore({
    confirmedItems,
    mandatoryChecklist,
    unclearItems,
    conflicts,
    userAdditions,
  });

  res.json({
    mandatoryChecklist,
    missing,
    readinessScore,
    scoreBreakdown: breakdown,
  });
});

/**
 * POST /api/proposal
 * Generates formal proposal using only confirmed items + separated user additions,
 * then deterministically checks and strips any unsupported claims via proposalChecker.js.
 */
app.post("/api/proposal", rateLimit, async (req, res) => {
  try {
    const {
      confirmedItems = [],
      userAdditions = [],
      checklist = [],
      vagueTerms = [],
      questions = [],
      role = "freelancer",
      template = "formal_sow",
    } = req.body || {};
    const normalizedRole = role === "client" ? "client" : "freelancer";

    const rawProposal = await generateProposalDraft({
      confirmedItems,
      userAdditions,
      checklist,
      vagueTerms,
      questions,
      role: normalizedRole,
      template,
    });

    const checked = checkAndCleanProposal({
      proposalText: rawProposal,
      confirmedItems,
      userAdditions,
      role: normalizedRole,
    });

    return res.json({
      proposalText: checked.cleanedProposal,
      verified: checked.verified,
      flaggedItems: checked.flaggedItems,
      removedClaims: checked.removedClaims,
    });
  } catch (err) {
    console.error("Proposal error:", err);
    return res.status(500).json({ error: "Failed to generate proposal." });
  }
});

export function buildAnalyzeFallbackResponse(requestText, role, llmError) {
  const status = llmError?.httpStatus ?? extractHttpStatus(llmError);
  const aiBusy = Boolean(llmError?.aiBusy || status === 503 || status === 429);
  const basicResult = runBasicFallbackAnalysis(requestText, role);
  if (aiBusy) {
    basicResult.meta = { ...(basicResult.meta || {}), aiBusy: true };
  }
  return basicResult;
}

// Only start listening when run directly (not when imported by tests or Vercel serverless)
if (process.env.NODE_ENV !== "test" && !process.env.VERCEL) {
  app.listen(PORT, () => {
    const llmReady = isLlmConfigured();
    console.log(`BriefReady backend running on http://localhost:${PORT} (LLM configured: ${llmReady})`);
  });
}

export default app;
