const DEFAULT_API_BASE = import.meta.env.DEV ? "http://localhost:5000" : "";
const API_BASE = (import.meta.env.VITE_API_URL || DEFAULT_API_BASE).replace(/\/$/, "");

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export function checkHealth() {
  return requestJson("/api/health");
}

export function analyzeRequest({ requestText, role }) {
  return requestJson("/api/analyze", {
    method: "POST",
    body: JSON.stringify({ requestText, role }),
  });
}

export function evaluateFollowup({ question, userAnswer, followUpCount, role }) {
  return requestJson("/api/clarify/followup", {
    method: "POST",
    body: JSON.stringify({ question, userAnswer, followUpCount, role }),
  });
}

export function recalculateReadiness({ requestText, confirmedItems, unclearItems, conflicts, userAdditions }) {
  return requestJson("/api/recalculate", {
    method: "POST",
    body: JSON.stringify({ requestText, confirmedItems, unclearItems, conflicts, userAdditions }),
  });
}

export function generateProposal({
  confirmedItems,
  userAdditions,
  checklist,
  vagueTerms = [],
  questions = [],
  role,
  template = "formal_sow",
}) {
  return requestJson("/api/proposal", {
    method: "POST",
    body: JSON.stringify({ confirmedItems, userAdditions, checklist, vagueTerms, questions, role, template }),
  });
}
