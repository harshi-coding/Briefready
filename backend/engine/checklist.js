/**
 * Deterministic pure-JS missing-decisions checklist engine.
 * Evaluates the 5 mandatory missing-decision checks on every request.
 */

const VAGUE_TIMELINE_ONLY_REGEX = /\b(asap|soon|quickly|fast|urgent|immediately|whenever|tbd)\b/i;
const SPECIFIC_PAGE_COUNT_REGEX = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|single|multi)[-\s]?(page|pages|screen|screens|section|sections|view|views)\b/i;
const SPECIFIC_DATE_REGEX = /\b((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s+\d{4})?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2}|in\s+\d+\s+(?:day|days|week|weeks|month|months)|within\s+\d+\s+(?:day|days|week|weeks|month|months)|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|end\s+of\s+(?:week|month|q[1-4])))\b/i;
const TEXT_OWNER_REGEX = /\b((?:i|we|client|you|freelancer|copywriter|team)\s+(?:will\s+|can\s+|should\s+|to\s+)?(?:write|provide|supply|send|deliver|handle|prepare)\s+(?:all\s+|the\s+)?(?:text|copy|written\s+content|menu\s+text|descriptions|wording|content))\b/i;
const ORDERING_FLOW_REGEX = /\b(pickup\s+only|delivery\s+only|pickup\s+(?:and|or)\s+delivery|shopping\s+cart|checkout\s+(?:flow|via)|stripe\s+checkout|paypal\s+checkout|order\s+(?:form|via\s+whatsapp|via\s+email|by\s+phone)|in-person\s+payment|cash\s+on\s+delivery)\b/i;
const FEATURE_WORKFLOW_REGEX = /\b(how\s+.*\s+works|step-by-step|workflow|checkout\s+flow|booking\s+flow|registration\s+flow)\b/i;
const DEFINITION_OF_DONE_REGEX = /\b(definition\s+of\s+done|finished\s+means|complete\s+when|live\s+on\s+(?:our|the|my)\s+domain|deployed\s+to|accepted\s+after|sign[- ]?off|revision\s+rounds?\s+included|launch\s+checklist)\b/i;

/**
 * Evaluates whether the 5 mandatory decisions are clearly answered in confirmed items,
 * original text, or approved/resolved user additions.
 */
export function evaluateMandatoryChecklist({
  requestText = "",
  confirmedItems = [],
  userAdditions = [],
}) {
  const lowerReq = requestText.toLowerCase();
  const hasMenuOrOrder = /\b(menu|order|ordering)\b/i.test(requestText);
  const confirmedText = confirmedItems
    .map((item) => `${item.summary || ""} ${item.quote || ""}`)
    .join(" ");

  const additionMap = new Map();
  for (const add of userAdditions) {
    const ans = typeof add?.answer === "string" ? add.answer.trim() : "";
    const isPlaceholder = /(?:write[\s\S]*\bbelow\b|write your own answer)/i.test(ans);
    if (add && add.decisionId && ans && !add.isVague && add.status !== "To be confirmed" && !isPlaceholder) {
      additionMap.set(add.decisionId, add);
    }
  }

  const combinedVerified = `${requestText} ${confirmedText}`;

  const checks = [
    {
      id: "pages_scope",
      title: "Number of pages",
      category: "Scope size",
      description: "Exact number of pages or screens to build.",
      satisfiedByText: SPECIFIC_PAGE_COUNT_REGEX.test(combinedVerified),
    },
    {
      id: "content_owner",
      title: hasMenuOrOrder ? "Who writes the menu text" : "Who writes the text & supplies assets",
      category: "Content owner",
      description: hasMenuOrOrder
        ? "Client mentioned sending photos, but never stated who writes the menu text or page copy."
        : "Who is responsible for writing all copy and supplying final assets.",
      satisfiedByText: TEXT_OWNER_REGEX.test(combinedVerified),
    },
    {
      id: "feature_workflow",
      title: hasMenuOrOrder ? "How ordering should work" : "How key features should work",
      category: "Feature workflow",
      description: hasMenuOrOrder
        ? "Client asked for a way to order, chat, and payments, without specifying pickup/delivery, cart, or checkout flow."
        : "How requested features behave end-to-end for users.",
      satisfiedByText: hasMenuOrOrder
        ? ORDERING_FLOW_REGEX.test(combinedVerified)
        : (ORDERING_FLOW_REGEX.test(combinedVerified) || FEATURE_WORKFLOW_REGEX.test(combinedVerified)),
    },
    {
      id: "launch_date",
      title: "Exact launch date",
      category: "Deadline",
      description: VAGUE_TIMELINE_ONLY_REGEX.test(lowerReq)
        ? "Only vague timing words were used; no calendar date or week count was provided."
        : "Target calendar launch date or concrete timeframe.",
      satisfiedByText: SPECIFIC_DATE_REGEX.test(combinedVerified),
    },
    {
      id: "definition_of_done",
      title: 'What "finished" means',
      category: "Definition of done",
      description: "Acceptance criteria, hosting/domain handoff, and revision limits for completion.",
      satisfiedByText: DEFINITION_OF_DONE_REGEX.test(combinedVerified),
    },
  ];

  return checks.map((check) => {
    const userResolution = additionMap.get(check.id);
    if (check.satisfiedByText) {
      return {
        id: check.id,
        title: check.title,
        category: check.category,
        description: check.description,
        status: "Confirmed",
        resolvedBy: "request",
        quote: null,
      };
    }
    if (userResolution) {
      return {
        id: check.id,
        title: check.title,
        category: check.category,
        description: check.description,
        status: "To be confirmed",
        resolvedBy: "user_addition",
        userAnswer: userResolution.answer,
      };
    }
    return {
      id: check.id,
      title: check.title,
      category: check.category,
      description: check.description,
      status: "Missing",
      resolvedBy: null,
      quote: null,
    };
  });
}
