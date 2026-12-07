# BriefReady — Technical Decisions

## 1. Purpose

This document explains the main technical decisions made while developing BriefReady and how they support the product's goal: helping users clarify project requirements without presenting assumptions as confirmed facts.

## 2. Technology Choices

| Technology | Purpose | Reason for use |
|---|---|---|
| React | Frontend interface | Builds the interactive user experience |
| Vite | Frontend tooling | Provides frontend development and build tooling |
| Node.js | Backend runtime | Runs the server-side JavaScript application |
| Express | Backend framework | Handles API endpoints and requests |
| Google Gemini | AI-assisted processing | Helps interpret natural-language project requests |
| JavaScript verification modules | Requirement checking | Applies deterministic checks to extracted information |
| Vitest | Backend testing | Supports automated backend tests |
| Vercel | Deployment | Hosts the deployed application |

## 3. Why Google Gemini?

Project requests are written in natural language. Different clients may describe the same requirement in different ways.

Gemini is used to help interpret the request and produce structured information, including:

- Deliverables.
- Features.
- Constraints.
- Dates.
- Responsibilities.
- Unclear requirements.
- Vague terms.
- Potential conflicts.

The backend uses a structured response schema to organise the extracted information.

**Decision:** Use an AI model for language understanding, but do not rely on the model alone to decide whether an extracted requirement is confirmed.

## 4. Why Deterministic Quote Verification?

An AI model may produce a plausible summary that is not fully supported by the client's original wording.

BriefReady therefore uses a separate JavaScript verification engine.

The verifier:

- Normalises whitespace and letter case.
- Handles smart quotation marks.
- Checks whether the extracted quotation appears in the original request.
- Preserves the original text positions for matched quotations.
- Checks relevant numbers, dates and potential proper names in summaries against supporting quotations.

This allows the backend to distinguish information supported by the original request from information that needs further review.

**Decision:** Use deterministic verification as a safeguard rather than treating AI-generated output as automatically trustworthy.

## 5. Why a Separate Missing-Decision Checklist?

A project request can mention a general goal without settling the practical decisions needed to start work.

BriefReady checks five important decisions:

1. Page count and scope.
2. Content ownership.
3. Feature workflow.
4. Launch date.
5. Definition of done.

These checks help identify decisions that may otherwise be overlooked.

**Decision:** Evaluate important project decisions separately from general requirement extraction.

## 6. Why Deterministic Readiness Scoring?

A readiness score should be consistent and explainable.

BriefReady calculates the score using JavaScript rather than asking the AI model to assign an arbitrary percentage.

The scoring logic considers:

- Verified deliverables.
- Verified features.
- Verified responsibilities.
- The five mandatory decisions.
- User additions and their confirmation status.

The scoring implementation allocates 15 points to deliverables, 10 to features, 10 to responsibilities and 13 points to each of the five mandatory decisions.

The resulting score is clamped between 0 and 100.

The score is an informational indicator of requirement completeness. It is not a guarantee that a project is ready to begin.

## 7. Why Risk-Ranked Questions?

Not every missing detail creates the same level of project risk.

For example, the number of pages or the ordering workflow may affect project scope more significantly than a preference about visual style.

BriefReady uses a risk-ranking engine to prioritise important clarification questions.

The implementation prioritises high-risk decisions such as:

- Page count.
- Content ownership.
- Feature workflow.
- Launch date.
- Definition of done.
- Conflicts.

Visual style is assigned a lower priority.

**Decision:** Ask users to resolve high-impact uncertainties before lower-impact preferences.

## 8. Why Proposal Verification?

A proposal can accidentally introduce promises that were never agreed upon.

For example, an unsupported proposal might promise a particular launch date, number of revisions, delivery period or free service.

BriefReady uses a deterministic proposal checker to inspect generated proposal content.

It checks dates, numbers, currency amounts, names and common delivery promises against confirmed information and permitted additions.

In Freelancer mode, user additions that still require client confirmation are not automatically treated as confirmed facts.

Unsupported claims can be removed and recorded for review.

**Decision:** Check generated proposals against the available confirmed information instead of assuming that generated text is accurate.

## 9. Why Basic Mode?

The application should remain useful when the external AI service is not configured or cannot be reached.

BriefReady includes rule-based processing through its Basic Mode fallback.

This reduces complete dependence on the external AI service.

The Gemini service also includes request timeouts, retry handling for certain temporary service errors and support for a configured fallback model.

**Decision:** Provide a rule-based alternative and bounded AI request handling to improve resilience.

Basic Mode has limitations: rule-based interpretation may not understand every possible natural-language expression.

## 10. API and Deployment Decisions

The frontend and backend communicate through HTTP API endpoints.

The main API operations cover:

- Project request analysis.
- Clarification follow-up.
- Readiness recalculation.
- Proposal generation and checking.
- Backend health checking.

The repository includes a Vercel configuration that builds the frontend and routes API requests through the serverless entry point.

Environment variables are used for configuration so that secret credentials do not need to be stored in source code.

## 11. Privacy and Human Oversight

BriefReady is designed as a decision-support tool.

It does not replace agreement between the client and freelancer.

Users should:

- Review generated information.
- Confirm unresolved decisions with the client.
- Review proposals before sharing them.
- Avoid entering sensitive information unless necessary.
- Keep API keys out of public source code.

When Gemini is used, request content is sent to Google's external AI service for processing. Users should account for that when deciding what information to submit.

## 12. Limitations and Trade-offs

| Decision or component | Limitation |
|---|---|
| Gemini extraction | AI output may contain errors or incomplete interpretations |
| Quote verification | Matching quotations does not prove that every interpretation is correct |
| Rule-based fallback | May miss complex or unusual wording |
| Mandatory checklist | Five checks cannot cover every possible project decision |
| Readiness score | A numerical score cannot represent every aspect of project readiness |
| Proposal checker | Pattern-based checks cannot guarantee detection of every unsupported claim |

Human review remains necessary.

## 13. Summary

BriefReady combines AI-assisted natural-language processing with deterministic JavaScript verification and scoring.

The main technical principle is to use AI to help interpret requests while using explicit checks to reduce unsupported claims.

This design aims to make project requirements more transparent, reviewable and easier to clarify before development begins.
