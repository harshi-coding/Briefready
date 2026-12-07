/**
 * Deterministic pure-JS readiness scoring and risk-ranking engine.
 * Readiness score is informational only and computed strictly by code.
 */

const RISK_PRIORITY_ORDER = {
  "High risk": 0,
  "Medium risk": 1,
  "Low risk": 2,
};

const DECISION_PRIORITY = {
  pages_scope: 1,
  content_owner: 2,
  feature_workflow: 3,
  launch_date: 4,
  definition_of_done: 5,
  conflict: 6,
  budget_clarity: 7,
  timeline_clarity: 8,
  visual_style: 9,
};

/**
 * Calculates readinessScore (0-100) from confirmed items, mandatory checklist,
 * unclear items, conflicts, and user additions.
 */
export function calculateReadinessScore({
  confirmedItems = [],
  mandatoryChecklist = [],
  unclearItems = [],
  conflicts = [],
  userAdditions = [],
}) {
  // Total key decision points (sum = 100):
  // - Deliverable confirmed: 15 pts
  // - Features confirmed: 10 pts
  // - Responsibilities / client-supplied assets confirmed: 10 pts
  // - 5 mandatory decisions: 13 pts each (65 pts total)
  // Note: Unresolved conflicts cap or deduct clarity if unresolved.
  let confirmedScore = 0;
  const isVerifiedClientQuote = (i) =>
    Boolean(i && typeof i.quote === "string" && i.quote.trim().length > 0 && i.verified !== false);

  const hasDeliverable = confirmedItems.some((i) => i.category === "deliverables" && isVerifiedClientQuote(i));
  const hasFeatures = confirmedItems.some((i) => i.category === "features" && isVerifiedClientQuote(i));
  const hasResponsibility = confirmedItems.some((i) => i.category === "responsibilities" && isVerifiedClientQuote(i));

  if (hasDeliverable) confirmedScore += 15;
  if (hasFeatures) confirmedScore += 10;
  if (hasResponsibility) confirmedScore += 10;

  const resolvedUserKeys = new Set(
    (userAdditions || [])
      .filter((a) => {
        const ans = typeof a?.answer === "string" ? a.answer.trim() : "";
        const isPlaceholder = /(?:write[\s\S]*\bbelow\b|write your own answer)/i.test(ans);
        return a && ans && !a.isVague && a.status !== "To be confirmed" && !isPlaceholder;
      })
      .map((a) => a.decisionId || a.questionId)
  );

  let awaitingConfirmationScore = 0;
  let resolvedMandatory = 0;
  for (const check of mandatoryChecklist) {
    const isClientConfirmed = check.status === "Confirmed" && check.resolvedBy !== "user_addition";
    if (isClientConfirmed) {
      confirmedScore += 13;
      resolvedMandatory++;
    } else if (check.resolvedBy === "user_addition" || resolvedUserKeys.has(check.id)) {
      awaitingConfirmationScore += 13;
      resolvedMandatory++;
    }
  }

  // Clamp 0..100
  const clampedConfirmed = Math.max(0, Math.min(100, Math.round(confirmedScore)));
  const clampedAwaiting = Math.max(0, Math.min(100, Math.round(awaitingConfirmationScore)));
  const clamped = Math.max(0, Math.min(100, Math.round(confirmedScore + awaitingConfirmationScore)));

  const totalKeyDecisions = 3 + (mandatoryChecklist.length || 5);
  const resolvedKeyDecisions =
    (hasDeliverable ? 1 : 0) +
    (hasFeatures ? 1 : 0) +
    (hasResponsibility ? 1 : 0) +
    resolvedMandatory;

  return {
    readinessScore: clamped,
    breakdown: {
      resolvedKeyDecisions,
      totalKeyDecisions,
      unresolvedConflicts: conflicts.length,
      vagueTermCount: unclearItems.length,
      confirmedScore: clampedConfirmed,
      awaitingConfirmationScore: clampedAwaiting,
    },
  };
}

/**
 * Assigns risk tier based on category/decisionId if not already explicitly set,
 * and sorts clarification questions strictly with Missing decisions and highest
 * rework risk first (e.g., pages, content owner, ordering flow, launch date
 * before visual style like "modern").
 */
export function rankQuestionsByRisk(questions = []) {
  return [...questions]
    .map((q) => {
      const riskTier = normalizeRiskTier(q);
      const priority = DECISION_PRIORITY[q.decisionId] ?? (riskTier === "High risk" ? 10 : riskTier === "Medium risk" ? 20 : 30);
      return {
        ...q,
        riskTier,
        _priority: priority,
      };
    })
    .sort((a, b) => {
      const tierDiff = (RISK_PRIORITY_ORDER[a.riskTier] ?? 9) - (RISK_PRIORITY_ORDER[b.riskTier] ?? 9);
      if (tierDiff !== 0) return tierDiff;
      return a._priority - b._priority;
    })
    .map(({ _priority, ...rest }) => rest);
}

function normalizeRiskTier(q) {
  if (q.decisionId && ["pages_scope", "content_owner", "feature_workflow", "launch_date", "definition_of_done", "conflict"].includes(q.decisionId)) {
    return "High risk";
  }
  if (q.decisionId === "visual_style") {
    return "Low risk";
  }
  if (q.riskTier === "High risk" || q.riskTier === "Medium risk" || q.riskTier === "Low risk") {
    return q.riskTier;
  }
  const lower = `${q.question || ""} ${q.topic || ""}`.toLowerCase();
  if (/(page|order|checkout|payment|menu text|copy|content|launch date|deadline|finished|done|conflict)/.test(lower)) {
    return "High risk";
  }
  if (/(budget|cheap|flexible|asap|soon|timeline)/.test(lower)) {
    return "Medium risk";
  }
  return "Low risk";
}
