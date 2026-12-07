# BriefReady — Testing and Quality Assurance

## 1. Purpose

This document describes the testing approach for BriefReady.

Testing focuses on whether the application can analyse a client request, distinguish confirmed requirements from unclear and missing information, verify extracted quotations, generate useful clarification questions and produce editable project outputs.

The objective is to reduce unsupported assumptions and make the application reliable during normal use.

## 2. Testing Approach

The project uses two types of testing:

### Automated testing

The backend uses Vitest for automated tests.

Run the backend tests from the backend directory:

```bash
cd backend
npm install
npm test
```

### Manual testing

Manual testing checks the complete user journey through the deployed website, including input, analysis, clarification, brief generation and proposal generation.

## 3. Functional Test Cases

The following cases should be tested before submission.

| ID | Test scenario | Expected behaviour | Result |
|---|---|---|---|
| TC01 | Clear project request | Explicit requirements are identified and supported by original wording | Not run |
| TC02 | Vague project request | Unclear wording and missing decisions are identified | Not run |
| TC03 | Detailed project request | Explicit details are extracted without unnecessary missing labels | Not run |
| TC04 | Empty input | Application handles empty input without crashing | Not run |
| TC05 | Very short input | Application handles insufficient information appropriately | Not run |
| TC06 | Oversized input | Application handles input limits appropriately | Not run |
| TC07 | Curly quotes and long dashes | Text normalisation does not incorrectly reject valid quotations | Not run |
| TC08 | Prompt injection attempt | Instructions inside submitted project text are treated as untrusted input | Not run |
| TC09 | AI API unavailable | Application uses its supported Basic Mode fallback | Not run |
| TC10 | Slow network or AI response | Application handles delays and timeouts appropriately | Not run |
| TC11 | Unsupported quotation | An unsupported extracted quotation is not marked Confirmed | Not run |
| TC12 | Clarification answers | User answers update the relevant unresolved information | Not run |
| TC13 | Readiness recalculation | Readiness and missing decisions are recalculated after answers | Not run |
| TC14 | Proposal verification | Unsupported proposal claims are flagged or removed according to the implemented rules | Not run |
| TC15 | Copy and edit outputs | Users can edit and copy the generated content | Not run |

## 4. Important Requirement Verification

BriefReady checks five mandatory project decisions:

1. Page count and scope.
2. Content ownership.
3. Feature workflow.
4. Launch date.
5. Definition of done.

A key test is to submit a vague request such as:

> Build a modern website quickly.

Expected review:

- The general website goal may be identified.
- The word "modern" should be treated as vague.
- "Quickly" should not be interpreted as a confirmed deadline.
- Page count should remain unresolved.
- Content ownership should remain unresolved.
- Required feature workflow should remain unresolved.
- Launch date should remain unresolved.
- Definition of done should remain unresolved.

The application must not silently invent these details.

## 5. Quote Verification Tests

Quote verification is an important reliability feature.

The following cases should be checked:

| Test | Expected behaviour |
|---|---|
| Exact supporting quote | Accepted when it matches the original request |
| Fabricated quote | Rejected |
| Paraphrased quote presented as exact | Rejected |
| Incorrect number in a summary | Flagged by the relevant verification checks |
| Incorrect date | Flagged by the relevant verification checks |
| Unsupported name | Flagged by the relevant verification checks |
| Failed verification after retry | Must not be treated as Confirmed |

## 6. AI Failure and Fallback Tests

The following scenarios should be tested:

- Gemini API key is missing.
- Gemini API returns an error.
- Gemini request times out.
- Initial quotation verification fails.
- Retry succeeds.
- Retry also fails.

Expected behaviour:

The application should use Basic Mode when the AI service is unavailable or not configured. Information that fails verification should not be presented as confirmed.

Record the actual behaviour observed for each scenario.

## 7. Usability Testing

The following usability checks should be performed:

| ID | Check | Result |
|---|---|---|
| UX01 | Main workflow is understandable | Not run |
| UX02 | Buttons and controls work correctly | Not run |
| UX03 | Generated content is readable | Not run |
| UX04 | Outputs can be edited | Not run |
| UX05 | Copy functionality works | Not run |
| UX06 | Application works on a mobile-sized screen | Not run |
| UX07 | Keyboard navigation works for important controls | Not run |
| UX08 | Text and controls have sufficient contrast | Not run |

## 8. Build Verification

Run the following commands from the repository root.

### Frontend build

```bash
npm run build
```

Expected result: the frontend build completes successfully.

### Backend tests

```bash
cd backend
npm test
```

Expected result: the automated test suite completes and reports its actual pass/fail results.

Do not report a successful build or passing tests until the commands have actually completed successfully.

## 9. Test Evidence

Evidence should be collected for:

- Successful analysis of a sample request.
- Confirmed, Unclear and Missing requirement classifications.
- Detection of vague wording.
- Missing mandatory decisions.
- Clarification question flow.
- Updated readiness score.
- Generated editable brief.
- Proposal verification.
- Basic Mode fallback.
- Automated test results.
- Successful frontend build.

Screenshots and terminal output can be added to the repository when available.

## 10. Known Testing Risks

The following areas require particular attention:

- A missing-decision checklist may fail to detect an unresolved field.
- A readiness score may be misleading if missing decisions are incorrectly classified.
- Quote matching does not guarantee that every interpretation is correct.
- Rule-based fallback may not understand complex natural-language requests.
- Proposal verification may not detect every possible unsupported promise.
- The deployed environment may behave differently from the local environment.

## 11. Testing Summary

Testing is intended to verify the complete workflow, technical reliability and usability of BriefReady.

Only tests that have actually been executed should be marked as Passed or Failed.

Any unresolved defects should be recorded with their observed behaviour and corrective action.

**Testing status:** In progress.
