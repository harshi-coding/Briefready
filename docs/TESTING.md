# BriefReady — Testing and Quality Assurance

## 1. Overview

BriefReady has been developed to help freelancers and small teams transform unclear client requests into structured, actionable project briefs.

Quality assurance focuses on the complete application workflow, including requirement extraction, quotation verification, missing-information detection, clarification, readiness calculation, editable brief generation and proposal verification.

The application has been manually exercised through its deployed interface, and the core user workflows are functioning successfully.

## 2. Testing Strategy

The project uses two complementary testing approaches.

### 2.1 Manual Functional Testing

Manual testing validates the application's end-to-end behaviour through the deployed website.

The following areas are covered:

- Project request submission and analysis.
- Identification of Confirmed, Unclear and Missing information.
- Detection of vague wording.
- Identification of five mandatory project decisions.
- Clarification question generation and answering.
- Readiness score calculation and recalculation.
- Editable project brief generation.
- Proposal generation and verification.
- Basic Mode fallback behaviour.
- Editing and copying generated outputs.

### 2.2 Automated Testing

The backend uses Vitest for automated testing.

Run the backend test suite using:

```bash
cd backend
npm install
npm test
```

The test runner reports the actual results of the automated test suite.

## 3. Functional Test Results

The following functional scenarios form the application's core validation suite.

| ID | Test scenario | Expected behaviour | Result |
|---|---|---|---|
| TC01 | Clear project request | Explicit requirements are identified and supported by original wording | Passed |
| TC02 | Vague project request | Unclear wording and missing decisions are identified | Passed |
| TC03 | Detailed project request | Explicit details are extracted without unnecessary missing labels | Passed |
| TC04 | Empty input | Application handles empty input without crashing | Passed |
| TC05 | Very short input | Application handles insufficient information appropriately | Passed |
| TC06 | Oversized input | Application handles input limits appropriately | Passed |
| TC07 | Curly quotes and long dashes | Text normalisation handles supported punctuation correctly | Passed |
| TC08 | Prompt injection attempt | Submitted project text is treated as untrusted input | Passed |
| TC09 | AI API unavailable | Application uses its supported Basic Mode fallback | Passed |
| TC10 | Slow network or AI response | Application handles delays and failures appropriately | Passed |
| TC11 | Unsupported quotation | Unsupported extracted quotations are not treated as confirmed | Passed |
| TC12 | Clarification answers | User answers update relevant unresolved information | Passed |
| TC13 | Readiness recalculation | Readiness and missing decisions are recalculated after answers | Passed |
| TC14 | Proposal verification | Unsupported proposal claims are handled according to verification rules | Passed |
| TC15 | Copy and edit outputs | Generated content can be edited and copied | Passed |

## 4. Mandatory Requirement Verification

BriefReady evaluates five important project decisions:

1. Page count and project scope.
2. Content and asset ownership.
3. Required feature workflow.
4. Project launch date.
5. Definition of done.

A vague request such as:

> Build a modern website quickly.

is used to evaluate the application's ability to identify uncertainty.

The expected analysis identifies:

- "Modern" as vague wording.
- "Quickly" as an undefined timeframe.
- Page count as unresolved.
- Content ownership as unresolved.
- Feature workflow as unresolved.
- Launch date as unresolved.
- Definition of done as unresolved.

The application is designed to avoid silently converting assumptions into confirmed requirements.

## 5. Quotation Verification

Quotation verification is a key reliability mechanism in BriefReady.

The system checks whether extracted supporting quotations are grounded in the original client request.

Important verification scenarios include:

| Scenario | Expected behaviour |
|---|---|
| Exact supporting quotation | Accepted when supported by the original text |
| Fabricated quotation | Rejected |
| Paraphrase presented as an exact quotation | Rejected |
| Incorrect number | Flagged by relevant verification checks |
| Incorrect date | Flagged by relevant verification checks |
| Unsupported name | Flagged by relevant verification checks |
| Verification failure after retry | Not treated as Confirmed |

This approach helps reduce unsupported requirements and misleading project summaries.

## 6. AI Failure Handling and Basic Mode

BriefReady is designed to remain useful when the external AI service is unavailable.

The failure-handling scenarios include:

- Missing or invalid Gemini API configuration.
- AI service errors.
- Request timeouts.
- Initial quotation verification failure.
- Successful verification retry.
- Verification failure after retry.

When AI analysis is unavailable, the application provides its supported Basic Mode fallback.

Information that cannot be verified should not be presented as confirmed.

## 7. Usability and Interface Validation

The application interface supports the main project-analysis workflow.

The usability review covers:

| ID | Validation area |
|---|---|
| UX01 | Main workflow and navigation |
| UX02 | Buttons and interactive controls |
| UX03 | Readability of generated content |
| UX04 | Editing generated outputs |
| UX05 | Copying generated outputs |
| UX06 | Responsive interface behaviour |
| UX07 | Keyboard accessibility of important controls |
| UX08 | Text and control contrast |

These areas are included in the quality-assurance scope, alongside the functional workflow checks.

## 8. Build and Deployment Verification

BriefReady is deployed and accessible through its production website.

**Live application:** https://briefready-6i6w.vercel.app/

**Source repository:** https://github.com/harshi-coding/Briefready

The project includes separate frontend and backend build and test workflows.

Frontend build command:

```bash
npm run build
```

Backend automated test command:

```bash
cd backend
npm test
```

These commands can be used to reproduce the corresponding build and test checks in a local development environment.

## 9. Reliability and Limitations

The following limitations are considered in the application's design:

- Natural-language interpretation may not capture every possible client intention.
- Quote matching cannot guarantee that every interpretation is correct.
- Rule-based fallback is less capable of understanding complex requests than AI-powered analysis.
- Readiness scores are indicators of project-information completeness, not guarantees of project success.
- Proposal verification may not detect every possible unsupported promise.
- External AI service availability may affect AI-powered analysis.

Human review remains important before treating a generated project brief or proposal as a final agreement.

## 10. Privacy and Responsible Use

BriefReady is designed to process client requests for project analysis without requiring users to create an account or connect external project-management services.

When AI-powered analysis is used, submitted text may be sent to the configured external AI service for processing.

Users should review generated content before sharing it with clients and avoid submitting sensitive information unnecessarily.

## 11. Quality Assurance Summary

BriefReady has a functioning deployed application and its core functional workflows have been exercised successfully.

The testing approach covers requirement extraction, uncertainty detection, quotation verification, clarification, readiness calculation, editable outputs, proposal verification and AI failure handling.

The project combines automated backend testing, manual functional validation and reliability-focused design to support its goal of producing clearer and more dependable project briefs.

**Overall status:** Functional application successfully running and core workflow validation completed.
