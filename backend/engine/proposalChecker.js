/**
 * Deterministic pure-JS proposal checker (no AI).
 * Inspects the formal proposal and extracts all dates, numbers, currency amounts,
 * proper names, and delivery promises. Compares them against confirmed items and
 * approved user additions, stripping and logging any unsupported claims.
 */

const PROMISE_PATTERNS = [
  /\bguarantee(?:d|s)?\b/i,
  /\bunlimited\s+revisions?\b/i,
  /\bfree\s+(?:maintenance|hosting|support|revisions?|domain|updates?)\b/i,
  /\bincluded\s+(?:for\s+)?free\b/i,
  /\b24\/7\s+support\b/i,
  /\b100%\s+(?:uptime|satisfaction|money[- ]back)\b/i,
  /\bdeliver(?:ed|y)?\s+(?:within|in|by)\s+\d+\s+(?:day|days|week|weeks|hour|hours)\b/i,
  /\blaunch(?:ed|ing)?\s+(?:by|within|in)\s+(?:\d+|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,
  /\bcomplete(?:d)?\s+(?:within|in|by)\s+\d+\s+(?:day|days|week|weeks|hour|hours)\b/i,
];

const CURRENCY_REGEX = /(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|INR|CAD|AUD)\b)/gi;

const DATE_REGEX = /\b(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s+\d{4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|in\s+\d+\s+(?:day|days|week|weeks|month|months)|within\s+\d+\s+(?:day|days|week|weeks|month|months))\b/gi;

const NUMBER_WITH_UNIT_REGEX = /\b\d+(?:\.\d+)?\s*(?:page|pages|screen|screens|revision|revisions|round|rounds|day|days|week|weeks|month|months|hour|hours|feature|features|item|items)\b/gi;

const STANDALONE_NUMBER_REGEX = /\b\d+(?:[.,]\d+)?\b/g;

// Standard structural / boilerplate terms allowed in proposal headings/labels
const ALLOWED_PROPOSAL_BOILERPLATE = new Set([
  "briefready", "proposal", "project", "scope", "overview", "confirmed", "requirements",
  "pending", "client", "confirmation", "deliverables", "features", "timeline", "budget",
  "constraints", "responsibilities", "next", "steps", "summary", "notes", "important",
  "dear", "hello", "hi", "thank", "regards", "best", "sincerely", "freelancer", "team",
  "added", "user", "original", "request", "status", "tbd", "to", "be", "agreed",
  "clarifications", "clarification", "open", "items", "questions", "definition", "done",
  "accepted", "section", "appendix", "disclaimer", "review", "please", "note", "based",
  "only", "verified", "grounded", "proposed", "decisions", "decision", "before", "kickoff",
  "needs", "not", "in", "from", "for", "of", "with", "and", "the", "your", "our", "by",
  "on", "at", "as", "or", "an", "into", "about", "during", "including", "without", "phase",
  "work", "agreement", "subject", "objective", "blockers", "action", "executive", "brief",
  "additions", "quoted", "my", "prepared", "date", "points", "confirm", "start",
  "provide", "objective", "open", "subject", "what", "asked", "next", "steps",
]);

const EXEMPT_PLACEHOLDER_REGEX = /\[(?:client name|your name|date)\]/gi;

/**
 * Checks a proposal line-by-line / sentence-by-sentence against confirmed items and
 * approved user additions. Strips any unsupported dates, numbers, currency amounts,
 * proper names, or delivery promises.
 */
export function checkAndCleanProposal({
  proposalText = "",
  confirmedItems = [],
  userAdditions = [],
  role = "freelancer",
}) {
  if (!proposalText || typeof proposalText !== "string") {
    return {
      proposalText: "",
      cleanedProposal: "",
      verified: true,
      removedClaims: [],
      flaggedItems: [],
    };
  }

  // Build allowed facts corpus.
  // In freelancer mode, userAdditions are "needs client confirmation", so any specific
  // numbers/dates from userAdditions are ONLY allowed on lines explicitly marked as
  // pending client confirmation, NEVER as confirmed facts.
  const confirmedCorpus = confirmedItems
    .map((item) => `${item.summary || ""} ${item.quote || ""}`)
    .join(" ")
    .toLowerCase();

  const approvedAdditionsCorpus = (userAdditions || [])
    .filter((add) => add && add.answer && (role === "client" || add.approvedByClient === true))
    .map((add) => `${add.topic || ""} ${add.answer || ""}`)
    .join(" ")
    .toLowerCase();

  const pendingAdditionsCorpus = (userAdditions || [])
    .filter((add) => add && add.answer)
    .map((add) => `${add.topic || ""} ${add.answer || ""}`)
    .join(" ")
    .toLowerCase();

  const allowedConfirmedText = `${confirmedCorpus} ${approvedAdditionsCorpus}`;

  const lines = proposalText.split(/\r?\n/);
  const cleanedLines = [];
  const removedClaims = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      cleanedLines.push("");
      continue;
    }

    // Preserve markdown headings or clear structural headers (without numbers/dates unless allowed)
    const isPendingLine = /pending\s+client\s+confirmation|to\s+be\s+confirmed|needs\s+client\s+confirmation|\bwe\s+suggest\b|\bcould\s+you\s+confirm\b|\bmy\s+note:/i.test(trimmed);
    const lineAllowedCorpus = isPendingLine
      ? `${allowedConfirmedText} ${pendingAdditionsCorpus}`
      : allowedConfirmedText;

    // Split line into sentences so we only strip the offending sentence rather than a whole paragraph
    const sentences = splitIntoSentences(rawLine);
    const keptSentences = [];

    for (const sentence of sentences) {
      const sTrimmed = sentence.trim();
      if (!sTrimmed) continue;

      // Ignore leading numbers at the start of section headings or numbered question lines ("1. ", "2) ")
      const contentWithoutListPrefix = sTrimmed.replace(/^(?:[-*]|\d+[.)])\s+/, "");
      const contentToCheck = contentWithoutListPrefix.replace(EXEMPT_PLACEHOLDER_REGEX, " ");
      const issues = findUnsupportedClaimsInSentence(contentToCheck, lineAllowedCorpus);

      if (issues.length > 0) {
        for (const issue of issues) {
          removedClaims.push({
            claim: issue.value,
            type: issue.type,
            reason: issue.reason,
            removedSentence: sTrimmed,
          });
        }
      } else {
        keptSentences.push(sentence);
      }
    }

    if (keptSentences.length > 0) {
      cleanedLines.push(keptSentences.join(" ").replace(/\s{2,}/g, " ").trimEnd());
    }
  }

  // Collapse excess blank lines created by stripped sentences
  const cleanedProposal = cleanedLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    proposalText: cleanedProposal,
    cleanedProposal,
    verified: true,
    removedClaims,
    flaggedItems: removedClaims,
  };
}

function findUnsupportedClaimsInSentence(text, allowedCorpus) {
  const issues = [];

  // 1. Delivery promises
  for (const pattern of PROMISE_PATTERNS) {
    const m = text.match(pattern);
    if (m) {
      const token = m[0];
      if (!allowedCorpus.includes(token.toLowerCase())) {
        issues.push({
          type: "promise",
          value: token,
          reason: `Unsupported delivery or scope promise ("${token}") not grounded in confirmed details.`,
        });
      }
    }
  }

  // 2. Currency amounts
  const currencies = text.match(CURRENCY_REGEX) || [];
  for (const cur of currencies) {
    const digitsOnly = cur.replace(/[^0-9.]/g, "");
    if (!allowedCorpus.includes(cur.toLowerCase()) && (!digitsOnly || !allowedCorpus.includes(digitsOnly))) {
      issues.push({
        type: "currency",
        value: cur,
        reason: `Unsupported currency amount ("${cur}") not found in confirmed details.`,
      });
    }
  }

  // 3. Dates
  const dates = text.match(DATE_REGEX) || [];
  for (const d of dates) {
    if (!allowedCorpus.includes(d.toLowerCase())) {
      issues.push({
        type: "date",
        value: d,
        reason: `Unsupported date or timeline ("${d}") not found in confirmed details.`,
      });
    }
  }

  // 4. Numbers with units (e.g., "5 pages", "2 revisions", "14 days")
  const unitNumbers = text.match(NUMBER_WITH_UNIT_REGEX) || [];
  for (const un of unitNumbers) {
    const numPart = un.match(/\d+(?:\.\d+)?/)?.[0];
    if (!allowedCorpus.includes(un.toLowerCase()) && (!numPart || !new RegExp(`\\b${escapeRegex(numPart)}\\b`).test(allowedCorpus))) {
      issues.push({
        type: "number",
        value: un,
        reason: `Unsupported quantity ("${un}") not found in confirmed details.`,
      });
    }
  }

  // 5. Any remaining standalone numbers
  const standaloneNums = text.match(STANDALONE_NUMBER_REGEX) || [];
  for (const num of standaloneNums) {
    if (!new RegExp(`\\b${escapeRegex(num)}\\b`).test(allowedCorpus)) {
      issues.push({
        type: "number",
        value: num,
        reason: `Unsupported number ("${num}") not found in confirmed details.`,
      });
    }
  }

  // 6. Proper names (mid-sentence capitalized words or brand names not in boilerplate or allowedCorpus)
  const cleanForNames = text.replace(/^#+\s*/, "").replace(/\*\*/g, "");
  const words = cleanForNames.split(/\s+/);
  words.forEach((rawWord, idx) => {
    const clean = rawWord.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'-]+$/g, "");
    if (!clean || clean.length < 2) return;
    const isProperLike = /^[A-Z][a-z]+$/.test(clean) || /[a-z][A-Z]/.test(clean);
    if (!isProperLike) return;
    const lower = clean.toLowerCase();
    // Skip first word of sentence/bullet/label
    const prevWord = idx > 0 ? words[idx - 1] : "";
    const afterColonOrPunct = idx === 0 || /[:.!?-]$/.test(prevWord);
    if (afterColonOrPunct && !/[a-z][A-Z]/.test(clean)) return;
    if (ALLOWED_PROPOSAL_BOILERPLATE.has(lower)) return;
    if (new RegExp(`\\b${escapeRegex(lower)}\\b`, "i").test(allowedCorpus)) return;

    issues.push({
      type: "name",
      value: clean,
      reason: `Unsupported proper name or brand ("${clean}") not found in confirmed details.`,
    });
  });

  // Deduplicate by type+value
  const seen = new Set();
  return issues.filter((issue) => {
    const key = `${issue.type}:${issue.value.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function splitIntoSentences(line) {
  // Keep bullet/list lines intact or split multi-sentence lines cleanly
  if (/^\s*(?:[-*#]|\d+[.)])\s+/.test(line)) {
    return [line];
  }
  return line.match(/[^.!?]+(?:[.!?]+|$)/g) || [line];
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
