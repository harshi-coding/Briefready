/**
 * Deterministic pure-JS verification engine (no AI).
 * Normalizes whitespace, case, and smart quotes while preserving exact
 * character offsets into the original request text.
 */

const SMART_QUOTE_MAP = {
  "\u201C": '"', // “
  "\u201D": '"', // ”
  "\u201E": '"', // „
  "\u201F": '"', // ‟
  "\u2018": "'", // ‘
  "\u2019": "'", // ’
  "\u201A": "'", // ‚
  "\u201B": "'", // ‛
};

const GENERIC_STARTER_WORDS = new Set([
  "a", "an", "the", "website", "site", "app", "application", "page", "pages",
  "menu", "order", "ordering", "chat", "payments", "payment", "photo", "photos",
  "image", "images", "text", "copy", "content", "budget", "launch", "deadline",
  "timeline", "date", "client", "freelancer", "user", "customer", "customers",
  "people", "online", "digital", "custom", "basic", "simple", "modern", "clean",
  "nice", "fast", "quick", "quickly", "soon", "asap", "cheap", "flexible",
  "deliverable", "feature", "features", "constraint", "constraints", "logo",
  "responsibility", "responsibilities", "project", "scope", "design", "bakery",
  "shop", "store", "small", "local", "business", "service", "services",
  "support", "contact", "about", "home", "landing", "booking", "checkout",
  "delivery", "pickup", "mobile", "responsive", "visual", "style", "branding",
  "send", "provide", "provides", "supply", "supplies", "write", "writes",
  "need", "needs", "want", "wants", "add", "build", "create", "develop",
  "keep", "make", "work", "works", "finished", "done", "completion", "review"
]);

const MONTH_OR_DAY_WORDS = new Set([
  "january", "jan", "february", "feb", "march", "mar", "april", "apr",
  "may", "june", "jun", "july", "jul", "august", "aug", "september", "sep", "sept",
  "october", "oct", "november", "nov", "december", "dec",
  "monday", "mon", "tuesday", "tue", "tues", "wednesday", "wed",
  "thursday", "thu", "thur", "thurs", "friday", "fri", "saturday", "sat", "sunday", "sun"
]);

/**
 * Normalizes a single character (smart quotes -> ASCII quotes, lowercase).
 */
function normalizeChar(ch) {
  const mapped = SMART_QUOTE_MAP[ch] ?? ch;
  return mapped.toLowerCase();
}

/**
 * Builds a normalized string alongside an index map back to the original text.
 * Consecutive whitespace characters collapse into a single space while tracking
 * the original [origStart, origEnd) span.
 */
export function buildNormalizedMap(text) {
  const chars = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      const wsStart = i;
      while (i < text.length && /\s/.test(text[i])) {
        i++;
      }
      // Collapse leading/internal whitespace to a single space
      if (chars.length > 0) {
        chars.push({ ch: " ", origStart: wsStart, origEnd: i });
      }
    } else {
      const norm = normalizeChar(ch);
      for (let k = 0; k < norm.length; k++) {
        chars.push({ ch: norm[k], origStart: i, origEnd: i + 1 });
      }
      i++;
    }
  }
  // Trim trailing collapsed space if any
  if (chars.length > 0 && chars[chars.length - 1].ch === " ") {
    chars.pop();
  }
  const normalized = chars.map((c) => c.ch).join("");
  return { normalized, map: chars };
}

/**
 * Normalizes a query quote string using the exact same rules.
 */
export function normalizeText(text) {
  if (!text || typeof text !== "string") return "";
  return buildNormalizedMap(text.trim()).normalized;
}

/**
 * Finds the exact normalized substring of `quote` inside `originalText`
 * and returns original { matched, startIndex, endIndex, exactSlice }.
 */
export function findNormalizedSubstring(originalText, quote) {
  if (!originalText || !quote || typeof quote !== "string") {
    return { matched: false, startIndex: -1, endIndex: -1, exactSlice: "" };
  }
  const normQuote = normalizeText(quote);
  if (!normQuote) {
    return { matched: false, startIndex: -1, endIndex: -1, exactSlice: "" };
  }

  const { normalized, map } = buildNormalizedMap(originalText);
  const idx = normalized.indexOf(normQuote);
  if (idx === -1) {
    return { matched: false, startIndex: -1, endIndex: -1, exactSlice: "" };
  }

  const startIndex = map[idx].origStart;
  const endIndex = map[idx + normQuote.length - 1].origEnd;
  return {
    matched: true,
    startIndex,
    endIndex,
    exactSlice: originalText.slice(startIndex, endIndex),
  };
}

/**
 * Extracts numbers, date tokens, and potential proper names from an item summary
 * and checks that each one also appears in the supporting quote.
 */
export function checkSummaryGroundedInQuote(summary, quote) {
  if (!summary || typeof summary !== "string") {
    return { grounded: true, missingTokens: [] };
  }
  const normQuote = normalizeText(quote);
  const missingTokens = [];

  // 1. Check all digits / numeric tokens (e.g., 5, 100, 2026, $500 -> 500)
  const numericMatches = summary.match(/\d+(?:[.,]\d+)?/g) || [];
  for (const num of numericMatches) {
    if (!normQuote.includes(num.toLowerCase())) {
      missingTokens.push({ type: "number", token: num });
    }
  }

  // 2. Check date-related words (months, weekdays, relative time words)
  const wordMatches = summary.match(/[A-Za-z0-9'-]+/g) || [];
  for (const word of wordMatches) {
    const lower = word.toLowerCase();
    if (MONTH_OR_DAY_WORDS.has(lower)) {
      const regex = new RegExp(`\\b${escapeRegex(lower)}\\b`, "i");
      if (!regex.test(normQuote)) {
        missingTokens.push({ type: "date", token: word });
      }
    }
  }

  // Check relative date phrases like "next week", "tomorrow", "next month"
  const relativeDatePhrases = ["tomorrow", "next week", "next month", "next year", "end of month", "end of week"];
  const lowerSummary = summary.toLowerCase();
  for (const phrase of relativeDatePhrases) {
    if (lowerSummary.includes(phrase) && !normQuote.includes(phrase)) {
      missingTokens.push({ type: "date", token: phrase });
    }
  }

  // 3. Check proper names / capitalized entity tokens in the summary
  // Strip optional category label prefix (e.g., "Deliverable: ")
  const colonIdx = summary.indexOf(":");
  const body = colonIdx !== -1 ? summary.slice(colonIdx + 1).trim() : summary.trim();
  const bodyWords = body.split(/\s+/);

  bodyWords.forEach((rawToken, idx) => {
    const clean = rawToken.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9'-]+$/g, "");
    if (!clean || clean.length < 2) return;

    const isAllCaps = /^[A-Z]{2,}$/.test(clean);
    const isCapitalized = /^[A-Z][a-zA-Z0-9'-]*$/.test(clean);
    const hasInternalCap = /[a-z][A-Z]/.test(clean); // e.g., WordPress, PayPal, iOS

    if (!isCapitalized && !hasInternalCap && !isAllCaps) return;

    const lowerClean = clean.toLowerCase();
    // Skip month/day already checked above
    if (MONTH_OR_DAY_WORDS.has(lowerClean)) return;

    // If it's the very first word after the colon/start and it's a common generic word, skip
    if (idx === 0 && GENERIC_STARTER_WORDS.has(lowerClean)) return;

    // For acronyms (like SEO, CRM, API) or mid-sentence capitalized words or brand names,
    // verify they exist in the quote
    const tokenRegex = new RegExp(`\\b${escapeRegex(lowerClean)}\\b`, "i");
    if (!tokenRegex.test(normQuote)) {
      missingTokens.push({ type: "name", token: clean });
    }
  });

  // Deduplicate missing tokens
  const seen = new Set();
  const uniqueMissing = missingTokens.filter((m) => {
    const key = `${m.type}:${m.token.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    grounded: uniqueMissing.length === 0,
    missingTokens: uniqueMissing,
  };
}

/**
 * Finds the closest matching text snippet in originalText when exact quote verification fails.
 */
export function findClosestSnippet(originalText, targetText) {
  if (!originalText || !targetText) {
    return { snippet: "", startIndex: -1, endIndex: -1, score: 0 };
  }

  // Split originalText into sentences/clauses while keeping exact indices
  const segments = [];
  const regex = /[^.!?\n]+[.!?]?/g;
  let match;
  while ((match = regex.exec(originalText)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadingSpaces = raw.length - raw.trimStart().length;
    const startIndex = match.index + leadingSpaces;
    const endIndex = startIndex + trimmed.length;
    segments.push({ snippet: trimmed, startIndex, endIndex });
  }

  if (segments.length === 0) {
    return {
      snippet: originalText.slice(0, Math.min(120, originalText.length)),
      startIndex: 0,
      endIndex: Math.min(120, originalText.length),
      score: 0,
    };
  }

  const targetTokens = new Set(
    (normalizeText(targetText).match(/[a-z0-9]+/g) || []).filter((t) => t.length > 1)
  );

  if (targetTokens.size === 0) {
    return { ...segments[0], score: 0 };
  }

  let best = { ...segments[0], score: 0 };
  for (const seg of segments) {
    const segTokens = new Set(
      (normalizeText(seg.snippet).match(/[a-z0-9]+/g) || []).filter((t) => t.length > 1)
    );
    if (segTokens.size === 0) continue;

    let overlap = 0;
    for (const tok of targetTokens) {
      if (segTokens.has(tok)) overlap++;
    }
    const union = new Set([...targetTokens, ...segTokens]).size;
    const jaccard = union > 0 ? overlap / union : 0;
    const recall = overlap / targetTokens.size;
    const score = recall * 0.7 + jaccard * 0.3;

    if (score > best.score) {
      best = { ...seg, score: Number(score.toFixed(3)) };
    }
  }

  return best;
}

/**
 * Verifies a list of extracted items (`confirmed` or `unclear`) against `originalText`.
 * Returns { verifiedItems, failedItems }.
 */
export function verifyExtractedItems(originalText, items = [], targetStatus = "Confirmed") {
  const verifiedItems = [];
  const failedItems = [];

  for (const item of items) {
    const quote = typeof item.quote === "string" ? item.quote.trim() : "";
    const summary = typeof item.summary === "string" ? item.summary.trim() : (item.title || "");

    const subMatch = findNormalizedSubstring(originalText, quote);

    if (!subMatch.matched) {
      const closest = findClosestSnippet(originalText, quote || summary);
      failedItems.push({
        ...item,
        summary,
        quote,
        status: "Needs review",
        verified: false,
        failureReason: "Quote was not found verbatim in the original request.",
        closestSnippet: closest.snippet,
        closestStartIndex: closest.startIndex,
        closestEndIndex: closest.endIndex,
      });
      continue;
    }

    // For Confirmed items (and Unclear items), numbers/dates/names in summary must appear in quote
    const grounding = checkSummaryGroundedInQuote(summary, subMatch.exactSlice);
    if (!grounding.grounded) {
      const missingList = grounding.missingTokens.map((m) => `${m.type} "${m.token}"`).join(", ");
      failedItems.push({
        ...item,
        summary,
        quote: subMatch.exactSlice,
        startIndex: subMatch.startIndex,
        endIndex: subMatch.endIndex,
        status: "Needs review",
        verified: false,
        failureReason: `Summary introduces ${missingList} not present in the supporting quote.`,
        closestSnippet: subMatch.exactSlice,
        closestStartIndex: subMatch.startIndex,
        closestEndIndex: subMatch.endIndex,
      });
      continue;
    }

    verifiedItems.push({
      ...item,
      summary,
      quote: subMatch.exactSlice,
      startIndex: subMatch.startIndex,
      endIndex: subMatch.endIndex,
      status: targetStatus,
      verified: true,
    });
  }

  return { verifiedItems, failedItems };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
