# BriefReady — System Architecture

## 1. Overview

BriefReady is a web application that helps freelancers and small teams convert ambiguous client project requests into structured, reviewable project briefs.

The application follows a frontend-backend architecture:

- **Frontend:** Collects the project request and displays the analysis and generated outputs.
- **Backend:** Handles API requests, requirement processing, verification, scoring and proposal checking.
- **AI service:** Google Gemini is used for structured AI-assisted extraction when configured.
- **Rule-based processing:** JavaScript verification and fallback logic help prevent unsupported information from being presented as confirmed.

## 2. High-Level Architecture

```text
              USER
               |
               v
       REACT FRONTEND
       (Vite Application)
               |
               | HTTP API Requests
               v
       EXPRESS BACKEND
               |
       +-------+--------+
       |       |        |
       v       v        v
   Gemini   Verification  Rule-based
   Service  and Scoring   Fallback
       |       |        |
       +-------+--------+
               |
               v
       STRUCTURED RESULTS
               |
               v
       REACT FRONTEND
               |
               v
       REVIEW / BRIEF /
       QUESTIONS / PROPOSAL
```

This diagram represents the main logical components and their responsibilities.

## 3. Frontend Architecture

The frontend is built using React and Vite.

The main interface components are organised under `frontend/src/components/`.

| Component | Responsibility |
|---|---|
| `Header.jsx` | Application header |
| `PasteScreen.jsx` | Accepts the original client request |
| `ReviewScreen.jsx` | Displays the requirement analysis |
| `ClarifyScreen.jsx` | Presents clarification questions |
| `BriefScreen.jsx` | Displays the structured project brief |
| `ProposalScreen.jsx` | Displays the proposal output |

`App.jsx` coordinates the main application interface.

The frontend communicates with the backend through `frontend/src/api/client.js`.

## 4. Backend Architecture

The backend uses Node.js and Express.

Its main responsibilities are divided into services and engine modules.

### AI Service

**File:** `backend/services/llmService.js`

This module handles integration with Google Gemini and structured AI output.

The AI service assists with interpreting project requests. Its output is not automatically trusted as confirmed information.

### Verification Engine

**File:** `backend/engine/verifier.js`

This module checks extracted quotations against the original request.

Its purpose is to prevent unsupported or incorrectly quoted information from being treated as confirmed.

### Missing-Decision Checklist

**File:** `backend/engine/checklist.js`

This module checks five important project decisions:

1. Number of pages.
2. Content ownership.
3. Feature workflow.
4. Launch date.
5. Definition of done.

It helps identify information that still needs client confirmation.

### Readiness and Risk Scoring

**File:** `backend/engine/scoring.js`

This module calculates the request readiness score and supports risk-based prioritisation of clarification questions.

### Proposal Verification

**File:** `backend/engine/proposalChecker.js`

This module checks proposal content for unsupported claims, including details such as dates, numbers, currency, names and promises.

### Basic Mode Fallback

**File:** `backend/engine/basicFallback.js`

When the AI service is unavailable or not configured, the application can use rule-based extraction rather than depending entirely on Gemini.

## 5. API Layer

The Express backend exposes API endpoints for the application's main operations.

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Backend health and configuration check |
| `POST /api/analyze` | Analyses the original project request |
| `POST /api/clarify/followup` | Processes clarification answers |
| `POST /api/recalculate` | Recalculates readiness and missing decisions |
| `POST /api/proposal` | Generates and checks proposal content |

The frontend uses these endpoints to communicate with the backend.

## 6. Requirement Analysis Flow

The main analysis process can be understood as follows:

1. The user enters a project request in the frontend.
2. The frontend sends the request to the backend.
3. The backend uses Gemini for structured extraction when available.
4. Extracted information is passed through deterministic verification.
5. Supporting quotations are checked against the original request.
6. Information that cannot pass verification is not treated as Confirmed.
7. Missing decisions and unclear wording are identified.
8. The results are returned to the frontend for review.

## 7. Verification and Fallback Flow

BriefReady uses multiple safeguards:

- **Initial extraction:** Gemini produces structured information.
- **Verification:** Backend JavaScript checks the supporting quotations.
- **Retry:** Items that fail quotation verification can be retried once.
- **Needs review:** Items that still fail verification are kept out of the Confirmed category.
- **Basic Mode:** Rule-based processing is used when Gemini is unavailable or not configured.

This design combines AI-assisted interpretation with deterministic checks.

## 8. Deployment Architecture

The repository includes a Vercel configuration for unified deployment.

The intended deployment arrangement is:

- The React/Vite frontend is built into `frontend/dist`.
- The API is routed through `api/index.js`.
- Vercel serves the frontend and handles API requests under `/api/*`.
- Environment variables are configured in the deployment environment rather than committed as secrets.

The deployed application is available at:

https://briefready-6i6w.vercel.app/

## 9. Design Principles

The architecture follows these principles:

1. **Grounded information:** A requirement should not be marked Confirmed without supporting evidence from the original request.
2. **Human oversight:** Users remain responsible for reviewing the generated brief and agreeing on unresolved decisions with clients.
3. **Separation of information:** User-added clarification answers should remain distinguishable from facts stated in the original request.
4. **Fallback reliability:** The application should have a rule-based path when the AI service is unavailable.
5. **Modularity:** Verification, scoring, checklist and proposal-checking responsibilities are separated into backend modules.

## 10. Limitations

- AI-generated interpretations may still require human review.
- Rule-based extraction may not recognise every possible way a client can express a requirement.
- Automated verification cannot replace agreement between the client and the person building the project.
- The architecture does not guarantee that every possible vague or missing requirement will be detected.

---

**BriefReady — Clarify first. Build with confidence.**
