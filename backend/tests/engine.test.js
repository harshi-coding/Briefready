import { describe, it, expect, vi } from "vitest";
import {
  findNormalizedSubstring,
  checkSummaryGroundedInQuote,
  verifyExtractedItems,
} from "../engine/verifier.js";
import { evaluateMandatoryChecklist } from "../engine/checklist.js";
import { calculateReadinessScore, rankQuestionsByRisk } from "../engine/scoring.js";
import { checkAndCleanProposal } from "../engine/proposalChecker.js";
import { runBasicFallbackAnalysis, stripOptionParentheticals } from "../engine/basicFallback.js";
import {
  isLlmConfigured,
  getModel,
  getFallbackModel,
  callGeminiWithRetry,
  generateProposalDraft,
  validateOverviewText,
  FIXED_OVERVIEW_SENTENCE,
} from "../services/llmService.js";
import fs from "fs";
import path from "path";

const BAKERY_SAMPLE =
  "Hi! I run a small bakery and need a website. Something modern and simple, with a menu and a way for people to order. I'll send the photos. Need it ASAP, my launch is soon. Also add chat and payments. Budget is flexible but keep it cheap.";

describe("Deterministic Verifier Engine", () => {
  it("verifies exact quotes with smart quotes and whitespace normalization and returns exact offsets", () => {
    const original = "Client wrote:\n\n  “I\u2019ll   send   the photos”  and   ‘need a menu’.";
    const quote = `"I'll send the photos"`;

    const match = findNormalizedSubstring(original, quote);
    expect(match.matched).toBe(true);
    expect(match.startIndex).toBeGreaterThan(-1);
    expect(match.endIndex).toBeGreaterThan(match.startIndex);
    expect(original.slice(match.startIndex, match.endIndex)).toBe("“I\u2019ll   send   the photos”");
  });

  it("rejects hallucinated quotes, never marks Confirmed, and returns Needs review with closest snippet", () => {
    const original = "I run a small bakery and need a website. I'll send the photos.";
    const hallucinated = [
      {
        category: "deliverables",
        summary: "Deliverable: e-commerce mobile app with loyalty points",
        quote: "we need a mobile app with loyalty points",
      },
    ];

    const { verifiedItems, failedItems } = verifyExtractedItems(original, hallucinated, "Confirmed");
    expect(verifiedItems).toHaveLength(0);
    expect(failedItems).toHaveLength(1);
    expect(failedItems[0].status).toBe("Needs review");
    expect(failedItems[0].verified).toBe(false);
    expect(failedItems[0].closestSnippet.length).toBeGreaterThan(0);
    expect(failedItems[0].closestStartIndex).toBeGreaterThanOrEqual(0);
  });

  it("rejects items whose summary introduces numbers, dates, or proper names missing from the supporting quote", () => {
    const original = "I need a website for my bakery. My launch is soon.";
    const ungroundedItems = [
      {
        category: "deliverables",
        summary: "Deliverable: 5-page website",
        quote: "need a website",
      },
      {
        category: "dates",
        summary: "Launch date: May 15",
        quote: "My launch is soon",
      },
      {
        category: "features",
        summary: "Feature: built on Shopify",
        quote: "need a website",
      },
    ];

    const { verifiedItems, failedItems } = verifyExtractedItems(original, ungroundedItems, "Confirmed");
    expect(verifiedItems).toHaveLength(0);
    expect(failedItems).toHaveLength(3);
    expect(failedItems.every((f) => f.status === "Needs review")).toBe(true);

    const numCheck = checkSummaryGroundedInQuote("Deliverable: 5-page website", "need a website");
    expect(numCheck.grounded).toBe(false);
    expect(numCheck.missingTokens.some((t) => t.type === "number" && t.token === "5")).toBe(true);
  });
});

describe("Scoring and Risk-Ranking Engine", () => {
  it("calculates deterministic readiness score and increases as user additions resolve missing decisions", () => {
    const confirmedItems = [
      { category: "deliverables", summary: "Deliverable: website", quote: "need a website" },
      { category: "features", summary: "Feature: menu", quote: "with a menu" },
      { category: "responsibilities", summary: "Client provides: photos", quote: "send the photos" },
    ];
    const checklistBefore = evaluateMandatoryChecklist({
      requestText: BAKERY_SAMPLE,
      confirmedItems,
      userAdditions: [],
    });
    const before = calculateReadinessScore({
      confirmedItems,
      mandatoryChecklist: checklistBefore,
      userAdditions: [],
    });
    expect(before.readinessScore).toBe(35);

    const additions = [
      { decisionId: "pages_scope", answer: "4 pages: Home, Menu, Order, Contact" },
      { decisionId: "content_owner", answer: "Client will write the menu text" },
    ];
    const checklistAfter = evaluateMandatoryChecklist({
      requestText: BAKERY_SAMPLE,
      confirmedItems,
      userAdditions: additions,
    });
    const after = calculateReadinessScore({
      confirmedItems,
      mandatoryChecklist: checklistAfter,
      userAdditions: additions,
    });
    expect(after.readinessScore).toBeGreaterThan(before.readinessScore);
    expect(after.readinessScore).toBe(61);
  });

  it("keeps Confirmed by client score unchanged when missing items only have user-added answers", () => {
    const confirmedItems = [
      { category: "deliverables", summary: "Deliverable: website", quote: "need a website", verified: true },
      { category: "features", summary: "Feature: menu", quote: "with a menu", verified: true },
      { category: "responsibilities", summary: "Client provides: photos", quote: "send the photos", verified: true },
    ];
    const allUserAdditions = [
      { decisionId: "pages_scope", answer: "5+ pages" },
      { decisionId: "content_owner", answer: "Client provides copy" },
      { decisionId: "feature_workflow", answer: "Simple order request form" },
      { decisionId: "launch_date", answer: "Within 2 weeks" },
      { decisionId: "definition_of_done", answer: "Live on client domain" },
    ];
    const checklist = evaluateMandatoryChecklist({
      requestText: BAKERY_SAMPLE,
      confirmedItems,
      userAdditions: allUserAdditions,
    });
    const score = calculateReadinessScore({
      confirmedItems,
      mandatoryChecklist: checklist,
      userAdditions: allUserAdditions,
    });

    expect(score.breakdown.confirmedScore).toBe(35);
    expect(score.breakdown.awaitingConfirmationScore).toBe(65);

    const noQuoteScore = calculateReadinessScore({
      confirmedItems: [{ category: "deliverables", summary: "Deliverable: website", quote: "" }],
      mandatoryChecklist: checklist,
      userAdditions: allUserAdditions,
    });
    expect(noQuoteScore.breakdown.confirmedScore).toBe(0);
    expect(noQuoteScore.breakdown.awaitingConfirmationScore).toBe(65);
  });

  it("ranks High risk missing decisions before Medium risk and Low risk visual style", () => {
    const rawQuestions = [
      { id: "q1", decisionId: "visual_style", riskTier: "Low risk", question: "What does modern mean?" },
      { id: "q2", decisionId: "budget_clarity", riskTier: "Medium risk", question: "What is your budget?" },
      { id: "q3", decisionId: "launch_date", riskTier: "High risk", question: "Exact launch date?" },
      { id: "q4", decisionId: "pages_scope", riskTier: "High risk", question: "How many pages?" },
      { id: "q5", decisionId: "content_owner", riskTier: "High risk", question: "Who writes the menu text?" },
    ];

    const ranked = rankQuestionsByRisk(rawQuestions);
    expect(ranked[0].decisionId).toBe("pages_scope");
    expect(ranked[1].decisionId).toBe("content_owner");
    expect(ranked[2].decisionId).toBe("launch_date");
    expect(ranked[3].riskTier).toBe("Medium risk");
    expect(ranked[ranked.length - 1].decisionId).toBe("visual_style");
  });
});

describe("Proposal Checker Engine", () => {
  it("blocks unsupported dates, numbers, currency amounts, proper names, and delivery promises", () => {
    const confirmedItems = [
      { summary: "Deliverable: website for a small bakery", quote: "I run a small bakery and need a website" },
      { summary: "Feature: menu and ordering", quote: "with a menu and a way for people to order" },
    ];

    const unverifiedAiProposal = [
      "Project Proposal",
      "We will build a website for your bakery featuring a menu and ordering.",
      "The website will include 5 pages and launch by June 15, 2026.",
      "Total investment is $1,500 with unlimited revisions included for free.",
      "Sarah will deploy it on Shopify within 14 days.",
    ].join("\n");

    const result = checkAndCleanProposal({
      proposalText: unverifiedAiProposal,
      confirmedItems,
      userAdditions: [],
      role: "freelancer",
    });

    expect(result.verified).toBe(true);
    expect(result.cleanedProposal).toContain("website for your bakery");
    expect(result.cleanedProposal).not.toContain("5 pages");
    expect(result.cleanedProposal).not.toContain("June 15, 2026");
    expect(result.cleanedProposal).not.toContain("$1,500");
    expect(result.cleanedProposal).not.toContain("unlimited revisions");
    expect(result.cleanedProposal).not.toContain("Shopify");
    expect(result.cleanedProposal).not.toContain("14 days");
    expect(result.removedClaims.length).toBeGreaterThanOrEqual(5);
  });
});

describe("Full Bakery Sample Request End-to-End (Basic Fallback)", () => {
  it("verifies zero unverified quotes are Confirmed and detects all 5 missing decisions and conflicts", () => {
    const result = runBasicFallbackAnalysis(BAKERY_SAMPLE, "freelancer");

    expect(result.isBasicMode).toBe(true);
    expect(result.mode).toBe("basic_fallback");
    expect(result.needsReview).toHaveLength(0);

    // Every Confirmed item must be verified and have exact offsets matching BAKERY_SAMPLE
    expect(result.confirmed.length).toBeGreaterThanOrEqual(3);
    for (const item of result.confirmed) {
      expect(item.status).toBe("Confirmed");
      expect(item.verified).toBe(true);
      expect(BAKERY_SAMPLE.slice(item.startIndex, item.endIndex)).toBe(item.quote);
    }

    // All 5 mandatory missing decisions must be flagged
    expect(result.missing).toHaveLength(5);
    const missingIds = result.missing.map((m) => m.id);
    expect(missingIds).toContain("pages_scope");
    expect(missingIds).toContain("content_owner");
    expect(missingIds).toContain("feature_workflow");
    expect(missingIds).toContain("launch_date");
    expect(missingIds).toContain("definition_of_done");

    // Vague terms captured with exact offsets
    const vagueWords = result.vagueTerms.map((v) => v.term.toLowerCase());
    expect(vagueWords).toEqual(expect.arrayContaining(["modern", "simple", "asap", "soon", "cheap", "flexible"]));

    // Conflicts detected
    expect(result.conflicts.length).toBe(2);

    // Readiness score is 35%
    expect(result.readinessScore).toBe(35);

    // Risk-ranked questions put High risk before Low risk
    expect(result.questions[0].riskTier).toBe("High risk");
    expect(result.questions[result.questions.length - 1].riskTier).toBe("Low risk");
  });

  it("extracts plain option choice without parenthetical details while keeping help text", () => {
    expect(stripOptionParentheticals("5+ pages (includes About, Gallery, FAQ)")).toEqual({
      plainChoice: "5+ pages",
      helpText: "includes About, Gallery, FAQ",
    });
    expect(stripOptionParentheticals("Within 2 weeks (requires minimal scope)")).toEqual({
      plainChoice: "Within 2 weeks",
      helpText: "requires minimal scope",
    });
    expect(stripOptionParentheticals("Keep all features (ordering, chat, payments) with an expanded budget")).toEqual({
      plainChoice: "Keep all features with an expanded budget",
      helpText: "ordering, chat, payments",
    });
  });
});

describe("LLM Model Configuration (FIX 4)", () => {
  it("runs in Basic Mode and logs a short warning without secrets when GEMINI_MODEL is missing", () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    const prevFallback = process.env.GEMINI_FALLBACK_MODEL;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      process.env.GEMINI_API_KEY = "dummy-secret-value-123";
      delete process.env.GEMINI_MODEL;
      delete process.env.GEMINI_FALLBACK_MODEL;

      expect(getModel()).toBe("");
      expect(getFallbackModel()).toBe("");
      expect(isLlmConfigured()).toBe(false);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const warningMsg = warnSpy.mock.calls[0].join(" ");
      expect(warningMsg).toContain("GEMINI_MODEL");
      expect(warningMsg).not.toContain("dummy-secret-value-123");

      process.env.GEMINI_MODEL = "my-configured-model";
      process.env.GEMINI_FALLBACK_MODEL = "my-fallback-model";
      expect(getModel()).toBe("my-configured-model");
      expect(getFallbackModel()).toBe("my-fallback-model");
      expect(isLlmConfigured()).toBe(true);
    } finally {
      warnSpy.mockRestore();
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prevModel;
      if (prevFallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
      else process.env.GEMINI_FALLBACK_MODEL = prevFallback;
    }
  });
});

describe("Busy-server retry and aiBusy meta (FIX 5)", () => {
  it("retries 503/429 up to 2 times (1.5s then 3s), tries fallback once, stays under 25s, and sets aiBusy on final 503/429", async () => {
    const waits = [];
    let currentTime = 0;
    const sleep = async (ms) => {
      waits.push(ms);
      currentTime += ms;
    };
    const now = () => currentTime;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      // 1. Retries 503 twice (1500ms, 3000ms) and succeeds on 3rd attempt
      let calls1 = 0;
      const res1 = await callGeminiWithRetry({
        primaryModel: "primary-m",
        fallbackModel: "fallback-m",
        sleep,
        now,
        callModel: async () => {
          calls1++;
          if (calls1 < 3) {
            const e = new Error("secret-api-key-should-not-log 503");
            e.status = 503;
            throw e;
          }
          return { text: "ok" };
        },
      });
      expect(res1.text).toBe("ok");
      expect(calls1).toBe(3);
      expect(waits).toEqual([1500, 3000]);
      for (const callArgs of warnSpy.mock.calls) {
        const logLine = callArgs.join(" ");
        expect(logLine).toContain("503");
        expect(logLine).not.toContain("secret-api-key-should-not-log");
      }

      // 2. Falls back once on 429 after 2 retries, and sets aiBusy: true if fallback also fails with 429
      waits.length = 0;
      const modelsTried = [];
      await expect(
        callGeminiWithRetry({
          primaryModel: "primary-m",
          fallbackModel: "fallback-m",
          sleep,
          now,
          callModel: async (m) => {
            modelsTried.push(m);
            const e = new Error("rate limited");
            e.status = 429;
            throw e;
          },
        })
      ).rejects.toMatchObject({ httpStatus: 429, aiBusy: true });
      expect(modelsTried).toEqual(["primary-m", "primary-m", "primary-m", "fallback-m"]);
      expect(waits).toEqual([1500, 3000]);

      // 3. Falls back once on 404 without retrying primary, aiBusy is false when final failure is 404
      const models404 = [];
      await expect(
        callGeminiWithRetry({
          primaryModel: "primary-m",
          fallbackModel: "fallback-m",
          sleep,
          now,
          callModel: async (m) => {
            models404.push(m);
            const e = new Error("not found");
            e.status = 404;
            throw e;
          },
        })
      ).rejects.toMatchObject({ httpStatus: 404, aiBusy: false });
      expect(models404).toEqual(["primary-m", "fallback-m"]);

      // 4. Budget cap (< 25s) stops retries if remaining budget after slow 24s attempt is too small
      currentTime = 0;
      let budgetCalls = 0;
      await expect(
        callGeminiWithRetry({
          primaryModel: "primary-m",
          fallbackModel: "fallback-m",
          sleep,
          now: () => currentTime,
          totalBudgetMs: 25000,
          callModel: async () => {
            budgetCalls++;
            currentTime += 24000;
            const e = new Error("busy");
            e.status = 503;
            throw e;
          },
        })
      ).rejects.toMatchObject({ aiBusy: true });
      expect(budgetCalls).toBe(2); // 1 primary (24s) + 1 fallback (wait 1500ms skipped since remaining <= 1550)

      // 5. Server fallback response attaches meta.aiBusy: true on 503/429
      const { buildAnalyzeFallbackResponse } = await import("../server.js");
      const busyFallback = buildAnalyzeFallbackResponse(BAKERY_SAMPLE, "freelancer", { httpStatus: 503, aiBusy: true });
      expect(busyFallback.isBasicMode).toBe(true);
      expect(busyFallback.meta).toEqual({ aiBusy: true });

      const normalFallback = buildAnalyzeFallbackResponse(BAKERY_SAMPLE, "freelancer", { httpStatus: 500, aiBusy: false });
      expect(normalFallback.isBasicMode).toBe(true);
      expect(normalFallback.meta).toBeUndefined();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("Express API Endpoints Integration", () => {
  it("handles /api/health, /api/analyze, /api/clarify/followup (max 1 round), /api/recalculate, and /api/proposal", async () => {
    const { default: app } = await import("../server.js");
    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/health`);
      expect(healthRes.status).toBe(200);
      const health = await healthRes.json();
      expect(health.status).toBe("ok");
      expect(typeof health.llmConfigured).toBe("boolean");

      // Validation > 4000 chars
      const tooLongRes = await fetch(`${base}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestText: "a".repeat(4001), role: "freelancer" }),
      });
      expect(tooLongRes.status).toBe(400);

      // Analyze Bakery Sample
      const analyzeRes = await fetch(`${base}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestText: BAKERY_SAMPLE, role: "freelancer" }),
      });
      expect(analyzeRes.status).toBe(200);
      const analyzed = await analyzeRes.json();
      expect(analyzed.readinessScore).toBe(35);
      expect(analyzed.missing).toHaveLength(5);

      // Followup round 0 with vague answer -> returns 1 follow-up question
      const follow0Res = await fetch(`${base}/api/clarify/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "What is your launch date?",
          userAnswer: "soon",
          followUpCount: 0,
          role: "freelancer",
        }),
      });
      const follow0 = await follow0Res.json();
      expect(follow0.needsFollowUp).toBe(true);
      expect(follow0.followUpQuestion).toBeTruthy();

      // Followup round 1 still vague -> resolves false / To be confirmed
      const follow1Res = await fetch(`${base}/api/clarify/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "What is your launch date?",
          userAnswer: "maybe",
          followUpCount: 1,
          role: "freelancer",
        }),
      });
      const follow1 = await follow1Res.json();
      expect(follow1.resolved).toBe(false);
      expect(follow1.status).toBe("To be confirmed");

      // FIX 2: "i dont know" triggers 1 follow-up then stays "To be confirmed", and placeholder text is never saved
      const idkRound0 = await fetch(`${base}/api/clarify/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "What is your launch date?",
          userAnswer: "i dont know",
          followUpCount: 0,
          role: "freelancer",
        }),
      }).then((r) => r.json());
      expect(idkRound0.needsFollowUp).toBe(true);

      const idkRound1 = await fetch(`${base}/api/clarify/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "What is your launch date?",
          userAnswer: "i dont know",
          followUpCount: 1,
          role: "freelancer",
        }),
      }).then((r) => r.json());
      expect(idkRound1.resolved).toBe(false);
      expect(idkRound1.status).toBe("To be confirmed");
      expect(idkRound1.isVague).toBe(true);

      const placeholderRes = await fetch(`${base}/api/clarify/followup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "What is your launch date?",
          userAnswer: "Specific calendar date (write exact date below)",
          followUpCount: 0,
          role: "freelancer",
        }),
      }).then((r) => r.json());
      expect(placeholderRes.resolved).toBe(false);
      expect(placeholderRes.status).toBe("To be confirmed");

      const placeholderChecklist = evaluateMandatoryChecklist({
        requestText: BAKERY_SAMPLE,
        confirmedItems: analyzed.confirmed,
        userAdditions: [
          { decisionId: "launch_date", answer: "Specific calendar date (write exact date below)" },
          { decisionId: "pages_scope", answer: "Write your own answer" },
        ],
      });
      expect(placeholderChecklist.find((c) => c.id === "launch_date").status).toBe("Missing");
      expect(placeholderChecklist.find((c) => c.id === "pages_scope").status).toBe("Missing");

      // Proposal generation in freelancer mode produces clean client-ready plain text across all 3 templates
      for (const [template, expectedHeading] of [
        ["formal_sow", "Project Scope Summary:"],
        ["client_email", "Subject: Project scope summary for"],
        ["executive_brief", "3. Open points"],
      ]) {
        const propRes = await fetch(`${base}/api/proposal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmedItems: analyzed.confirmed,
            userAdditions: [
              { decisionId: "pages_scope", topic: "Number of pages", answer: "4 pages" },
            ],
            checklist: analyzed.mandatoryChecklist,
            vagueTerms: analyzed.vagueTerms,
            role: "freelancer",
            template,
          }),
        });
        expect(propRes.status).toBe(200);
        const prop = await propRes.json();
        expect(prop.verified).toBe(true);
        expect(prop.proposalText).toContain(expectedHeading);
        expect(prop.proposalText).toContain("We suggest 4 pages. Could you confirm?");
        expect(prop.proposalText).not.toMatch(/[*#`]/);
        expect(prop.proposalText).not.toMatch(/^- /m);
        expect(prop.proposalText).not.toContain("(Client stated");
        expect(prop.proposalText).not.toContain("Added by user");
      }
    } finally {
      server.close();
    }
  });
});

describe("Client-Ready Proposal (FIX 8)", () => {
  it("produces clean plain text without markdown, bullets, or internal labels across templates and roles", async () => {
    const analyzed = runBasicFallbackAnalysis(BAKERY_SAMPLE, "freelancer");
    for (const role of ["freelancer", "client"]) {
      for (const template of ["formal_sow", "client_email", "executive_brief"]) {
        const raw = await generateProposalDraft({
          confirmedItems: analyzed.confirmed,
          userAdditions: [
            { decisionId: "pages_scope", topic: "Number of pages", answer: "5+ pages" },
            { decisionId: "launch_date", topic: "Exact launch date", answer: "i dont know", isVague: true, status: "To be confirmed" },
            { decisionId: "content_owner", topic: "Who writes the menu text", answer: "" },
          ],
          checklist: analyzed.mandatoryChecklist,
          vagueTerms: analyzed.vagueTerms,
          role,
          template,
        });
        const checked = checkAndCleanProposal({
          proposalText: raw,
          confirmedItems: analyzed.confirmed,
          userAdditions: [{ decisionId: "pages_scope", topic: "Number of pages", answer: "5+ pages" }],
          role,
        });
        const text = checked.cleanedProposal;

        // No markdown symbols, no "- " bullets, no internal labels
        expect(text).not.toMatch(/[*#_`]/);
        expect(text).not.toMatch(/^- /m);
        expect(text).not.toContain("(Client stated");
        expect(text).not.toContain("Added by user");
        expect(text).not.toContain("Confirmed Scope");
        expect(text).not.toContain("Needs review");
        expect(text).not.toContain("Missing");

        // Basic Mode uses fixed Overview sentence (formal_sow & executive_brief)
        if (template !== "client_email") {
          expect(text).toContain(FIXED_OVERVIEW_SENTENCE);
        }

        // Vague/empty answers stay plain questions with no suggestion
        expect(text).not.toContain("We suggest i dont know");

        // Role-specific perspective
        if (role === "client") {
          expect(text).toContain("I am requesting");
        } else {
          expect(text).toContain("We suggest 5+ pages. Could you confirm?");
        }
      }
    }
  });

  it("keeps section numbers and numbered questions through proposalChecker, and avoids integration/price/timeline on bakery sample", async () => {
    const analyzed = runBasicFallbackAnalysis(BAKERY_SAMPLE, "freelancer");
    const raw = await generateProposalDraft({
      confirmedItems: analyzed.confirmed,
      userAdditions: [],
      checklist: analyzed.mandatoryChecklist,
      vagueTerms: analyzed.vagueTerms,
      role: "freelancer",
      template: "formal_sow",
    });
    const checked = checkAndCleanProposal({
      proposalText: raw,
      confirmedItems: analyzed.confirmed,
      userAdditions: [],
      role: "freelancer",
    });
    const text = checked.cleanedProposal;

    expect(text).toContain("1. Overview");
    expect(text).toContain("2. What you have asked for");
    expect(text).toContain("3. What you will provide");
    expect(text).toContain("4. Points to confirm before we start");
    expect(text).toContain("5. Next steps");
    expect(text).toContain("Prepared for: [Client name]");
    expect(text).toContain("Prepared by: [Your name]");
    expect(text).toContain("Date: [Date]");
    expect(text).toContain("You will send the photos.");
    expect(text).toContain('Your message mentions "modern", "simple", "ASAP", "soon", "cheap", "flexible". Could you share examples or limits so we agree what these mean for this project?');
    expect(text).toContain("1. How many pages do you need on the website?");
    expect(text).not.toMatch(/\bintegration\b/i);
    expect(text).not.toMatch(/[$€£¥₹]|\b(?:USD|EUR|GBP)\b|\b\d+\s*(?:weeks?|days?|months?)\b/i);
  });

  it('keeps exactly $200 and 15 December and adds none for "I need a logo for $200 by 15 December."', async () => {
    const logoReq = "I need a logo for $200 by 15 December.";
    const analyzed = runBasicFallbackAnalysis(logoReq, "freelancer");
    const raw = await generateProposalDraft({
      confirmedItems: analyzed.confirmed,
      userAdditions: [],
      checklist: analyzed.mandatoryChecklist,
      vagueTerms: analyzed.vagueTerms,
      role: "freelancer",
      template: "formal_sow",
    });
    const checked = checkAndCleanProposal({
      proposalText: raw,
      confirmedItems: analyzed.confirmed,
      userAdditions: [],
      role: "freelancer",
    });
    const text = checked.cleanedProposal;

    expect(text).toContain("$200");
    expect(text).toContain("15 December");
    expect(text).not.toContain("What you will provide");
    expect(text).toContain("3. Points to confirm before we start");
    expect(text).toContain("4. Next steps");
    const currencies = text.match(/(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d{1,2})?)/g) || [];
    expect(currencies).toEqual(["$200"]);
  });

  it("flags ungrounded AI Overview words like 'payment processing integration' and excludes Source check from copied proposal", () => {
    const confirmedItems = [
      { category: "deliverables", summary: "Deliverable: website for a small bakery", quote: "need a website" },
      { category: "features", summary: "Feature: menu, ordering, chat, payments", quote: "with a menu and payments" },
    ];
    const badOverview = validateOverviewText(
      "We will build a bakery website with payment processing integration.",
      confirmedItems
    );
    expect(badOverview.valid).toBe(false);
    expect(badOverview.flaggedWords).toContain("integration");

    const goodOverview = validateOverviewText(
      "This summary sets out your request for a bakery website with menu and payments.",
      confirmedItems
    );
    expect(goodOverview.valid).toBe(true);

    // Verify ProposalScreen renders Source check panel collapsed & Copy copies only proposalText
    const proposalScreenSrc = fs.readFileSync(
      path.resolve(process.cwd(), "../frontend/src/components/ProposalScreen.jsx"),
      "utf8"
    );
    expect(proposalScreenSrc).toContain("Source check (for you, not copied)");
    expect(proposalScreenSrc).toContain("Added by you, needs client confirmation");
    expect(proposalScreenSrc).toContain("navigator.clipboard.writeText(proposalText)");
  });
});

