# BriefReady — Technical Decisions

## 1. Introduction

BriefReady is designed to transform incomplete or unclear client project requests into structured, reviewable project briefs.

The technical architecture follows one central principle:

**AI assists with understanding natural language, while deterministic verification helps prevent unsupported information from being presented as confirmed requirements.**

This document explains the major technology choices, implementation decisions, trade-offs and reliability considerations behind BriefReady.

## 2. Technology Stack

| Technology | Purpose | Technical justification |
|---|---|---|
| React | Frontend interface | Supports reusable components and interactive user workflows |
| Vite | Frontend tooling | Provides fast development and production build tooling |
| Node.js | Backend runtime | Enables JavaScript execution on the server |
| Express | Backend framework | Provides API routing and request handling |
| Google Gemini | AI-assisted processing | Interprets natural-language project requests and generates structured information |
| JavaScript verification modules | Requirement validation | Applies deterministic checks to extracted information |
| Vitest | Automated testing | Supports backend test execution |
| Vercel | Deployment | Hosts the deployed application and its configured API routes |

The application uses JavaScript across its frontend and backend, allowing a consistent development approach.

## 3. AI-Assisted Requirement Extraction

Client requests are commonly written in informal natural language. They may contain incomplete descriptions, vague terms, conflicting statements and missing project decisions.

Google Gemini is used to assist with interpreting these requests and organising the extracted information into structured data.

The extraction process covers:

- Project deliverables.
- Required features.
- Constraints and exclusions.
- Dates and deadlines.
- Responsibilities.
- Unclear requirements.
- Vague wording.
- Potential conflicts.

A structured response schema helps organise the extracted information for subsequent processing.

**Technical decision:** Use AI for natural-language understanding while keeping requirement verification separate from AI generation.

This separation reduces the risk of treating every generated statement as an established project fact.

## 4. Deterministic Quotation Verification

AI-generated summaries can sometimes contain information that is plausible but not explicitly supported by the original client request.

To address this, BriefReady uses a separate JavaScript verification engine.

Its responsibilities include:

- Normalising whitespace and letter case.
- Handling supported smart quotation marks and punctuation.
- Checking extracted quotations against the original request.
- Preserving source-text positions for matched quotations.
- Checking relevant numbers, dates and potential proper names in summaries against supporting quotations.

Information that fails verification should not automatically be classified as Confirmed.

**Technical decision:** Use deterministic source verification as a safeguard around AI-generated information.

This improves traceability and makes it easier for users to review where extracted requirements originated.

## 5. Mandatory Project Decision Checklist

A request can describe the general project without providing enough information to begin implementation.

BriefReady separately evaluates five important decisions:

1. Page count and project scope.
2. Content and asset ownership.
3. Feature workflow.
4. Launch date.
5. Definition of done.

These decisions represent important areas where missing information can create scope misunderstandings.

**Technical decision:** Evaluate mandatory project decisions independently from general requirement extraction.

This makes missing information more visible and helps users focus on decisions that need client confirmation.

## 6. Deterministic Readiness Scoring

BriefReady uses JavaScript-based scoring rather than relying on the AI model to assign a readiness percentage.

The scoring implementation allocates:

| Category | Maximum points |
|---|---:|
| Deliverables | 15 |
| Features | 10 |
| Responsibilities | 10 |
| Five mandatory project decisions | 65 |
| **Total** | **100** |

Each mandatory decision contributes 13 points.

The score is constrained to a range of 0–100.

The scoring process considers verified project information and the status of user-provided additions.

**Technical decision:** Use deterministic scoring to make readiness calculations consistent and explainable.

The score represents the completeness of available project information. It does not guarantee project success or replace professional judgement.

## 7. Risk-Ranked Clarification Questions

Not all missing information creates the same level of project risk.

For example, an unclear feature workflow can significantly affect scope, while a visual preference may be less critical to initial project planning.

BriefReady uses risk ranking to prioritise clarification questions.

Important areas include:

- Page count and scope.
- Content ownership.
- Feature workflow.
- Launch date.
- Definition of done.
- Requirement conflicts.

Lower-impact preferences, such as visual style, can be addressed after more important decisions.

**Technical decision:** Prioritise clarification according to potential project impact rather than presenting all missing information as equally important.

This helps users resolve high-impact uncertainties earlier.

## 8. Proposal Verification

Generated proposals can introduce commitments that were never agreed upon.

Examples include:

- Unsupported delivery dates.
- Unconfirmed revision limits.
- Unapproved delivery periods.
- Additional services or guarantees.
- Unsupported prices or other numerical commitments.

BriefReady includes a deterministic proposal-checking mechanism to compare proposal content against confirmed project information and permitted user additions.

In Freelancer mode, additions requiring client confirmation are not automatically treated as confirmed facts.

Unsupported claims can be identified and handled according to the implemented verification rules.

**Technical decision:** Validate generated proposal content against available project information instead of assuming generated text is automatically accurate.

## 9. Basic Mode and AI Resilience

Dependence on an external AI service can affect application availability.

BriefReady includes a rule-based Basic Mode fallback for situations where AI-powered analysis is unavailable or not configured.

The Gemini integration also supports bounded request handling, including timeouts, retry handling for supported temporary errors and a configurable fallback model.

**Technical decision:** Provide an alternative analysis path and controlled AI request handling to improve application resilience.

Basic Mode has limitations because rule-based processing cannot interpret every complex natural-language expression.

## 10. API and Deployment Architecture

The frontend communicates with the backend through HTTP API endpoints.

The main API operations support:

- Backend health checking.
- Project request analysis.
- Clarification follow-up.
- Readiness recalculation.
- Proposal generation and verification.

The repository includes a Vercel deployment configuration for the frontend and API routing.

Environment variables are used for deployment-specific configuration and external service credentials.

This keeps configuration separate from application source code and helps avoid exposing secret credentials in the public repository.

## 11. Privacy and Human Oversight

BriefReady is designed as a decision-support application, not a replacement for agreement between clients and freelancers.

The application helps users identify and review project information before making commitments.

Users should:

- Review extracted requirements.
- Confirm unresolved decisions with the client.
- Review generated proposals before sharing them.
- Avoid submitting unnecessary sensitive information.
- Keep API credentials out of public source code.

When Gemini is used, submitted request content is sent to Google's external AI service for processing.

Users should consider this when deciding what information to submit.

## 12. Technical Trade-offs and Limitations

| Component | Trade-off or limitation |
|---|---|
| Gemini extraction | AI output may contain errors or incomplete interpretations |
| Quote verification | A matching quotation does not guarantee that its interpretation is correct |
| Basic Mode | Rule-based processing may not understand complex or unusual wording |
| Mandatory checklist | Five mandatory checks cannot cover every possible project decision |
| Readiness scoring | A numerical score cannot represent every aspect of project readiness |
| Proposal verification | Pattern-based checks cannot guarantee detection of every unsupported commitment |
| External AI service | Availability and response times depend partly on the external provider |

Human review remains necessary, particularly before sharing a final project brief or proposal.

## 13. Conclusion

BriefReady combines AI-assisted natural-language processing with deterministic verification, requirement scoring and risk-based clarification.

The technical design separates language understanding from source verification, helping users distinguish explicit client requirements from uncertain or missing information.

The result is a more transparent and reviewable approach to project planning, with an emphasis on reducing unsupported assumptions before development begins.
