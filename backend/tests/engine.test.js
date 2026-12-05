import { describe, it, expect } from "vitest";
import {
  findNormalizedSubstring,
  checkSummaryGroundedInQuote,
  verifyExtractedItems,
} from "../engine/verifier.js";
import { evaluateMandatoryChecklist } from "../engine/checklist.js";
import { calculateReadinessScore, rankQuestionsByRisk } from "../engine/scoring.js";
import { checkAndCleanProposal } from "../engine/proposalChecker.js";
import { runBasicFallbackAnalysis } from "../engine/basicFallback.js";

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

      // Proposal generation in freelancer mode keeps user additions pending confirmation across all 3 templates
      for (const [template, expectedHeading] of [
        ["formal_sow", "Scope of Work Proposal"],
        ["client_email", "Subject: Project scope confirmation"],
        ["executive_brief", "Executive Project Brief"],
      ]) {
        const propRes = await fetch(`${base}/api/proposal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmedItems: analyzed.confirmed,
            userAdditions: [{ topic: "Number of pages", answer: "4 pages: Home, Menu, Order, Contact" }],
            checklist: analyzed.mandatoryChecklist,
            role: "freelancer",
            template,
          }),
        });
        expect(propRes.status).toBe(200);
        const prop = await propRes.json();
        expect(prop.verified).toBe(true);
        expect(prop.proposalText).toContain(expectedHeading);
        expect(prop.proposalText).toContain("Pending Client Confirmation");
        expect(prop.proposalText).toContain("Needs client confirmation");
      }
    } finally {
      server.close();
    }
  });
});

