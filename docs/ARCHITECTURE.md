# BriefReady — System Architecture

## 1. System Overview

BriefReady is a web application designed to help freelancers and small teams transform ambiguous client project requests into structured, reviewable project briefs.

The application follows a modular frontend-backend architecture supported by AI-assisted language processing and deterministic JavaScript verification.

The system consists of four primary layers:

- **Frontend:** Collects project requests and presents analysis, clarification questions, briefs and proposals.
- **Backend:** Handles API requests, requirement processing, verification, readiness scoring and proposal checking.
- **AI Processing:** Uses Google Gemini for structured natural-language extraction when available.
- **Deterministic Processing:** Uses JavaScript modules for quotation verification, missing-decision detection, scoring and fallback processing.

The architecture is designed to separate AI-generated interpretations from verified project information.

## 2. High-Level Architecture

```text
                  USER
                    |
                    v
          REACT FRONTEND (VITE)
                    |
                    | HTTP API Requests
                    v
             EXPRESS BACKEND
                    |
          +---------+----------+
          |         |          |
          v         v          v
       GEMINI   VERIFICATION  BASIC MODE
       SERVICE    ENGINE     FALLBACK
          |         |          |
          +---------+----------+
                    |
                    v
          STRUCTURED RESULTS
                    |
                    v
             REACT FRONTEND
                    |
          +---------+----------+
          |         |          |
          v         v          v
        REVIEW   CLARIFY      BRIEF
                              |
                              v
                           PROPOSAL
```

The diagram represents the logical application flow and the responsibilities of its major components.

## 3. Frontend Architecture

The frontend uses React and Vite to provide the application's interactive user experience.

The frontend source code is organised under:

`frontend/src/`

The main interface components are located in:

`frontend/src/components/`

| Component | Responsibility |
|---|---|
| `Header.jsx` | Displays the application header |
| `PasteScreen.jsx` | Collects the original client project request |
| `ReviewScreen.jsx` | Presents extracted requirements and their verification status |
| `ClarifyScreen.jsx` | Displays questions for unresolved project decisions |
| `BriefScreen.jsx` | Presents the structured project brief |
| `ProposalScreen.jsx` | Displays the generated proposal and verification results |

`App.jsx` coordinates the main application interface and workflow.

The API communication layer is located at:

`frontend/src/api/client.js`

This module connects the frontend to the backend endpoints and supports the application's analysis and generation workflows.

## 4. Backend Architecture

The backend uses Node.js and Express.

Backend responsibilities are separated into service and engine modules to keep the main processing logic organised.

### 4.1 AI Processing Service

**Module:** `backend/services/llmService.js`

Responsible for communication with Google Gemini.

Its role includes:

- Sending project requests for AI-assisted interpretation.
- Requesting structured extraction results.
- Handling AI service responses.
- Supporting configured fallback model and request handling.

AI-generated results are passed through the relevant verification processes rather than being automatically treated as confirmed requirements.

### 4.2 Quotation Verification Engine

**Module:** `backend/engine/verifier.js`

Checks extracted supporting quotations against the original client request.

Its responsibilities include:

- Checking quotation support.
- Handling text normalisation.
- Identifying unsupported extracted information.
- Supporting verification and retry handling.

This module helps preserve traceability between extracted requirements and the client's original wording.

### 4.3 Missing-Decision Checklist

**Module:** `backend/engine/checklist.js`

Evaluates five mandatory project decisions:

1. Page count and scope.
2. Content ownership.
3. Feature workflow.
4. Launch date.
5. Definition of done.

The checklist helps identify important information that has not yet been established.

### 4.4 Readiness and Risk Scoring

**Module:** `backend/engine/scoring.js`

Responsible for calculating project readiness and supporting risk-based prioritisation.

The scoring logic evaluates available project information, while clarification prioritisation helps users focus on important unresolved decisions.

### 4.5 Proposal Verification

**Module:** `backend/engine/proposalChecker.js`

Checks generated proposal content against available confirmed project information.

It helps identify unsupported commitments, including relevant dates, numbers, currency values, names and delivery promises.

### 4.6 Basic Mode Fallback

**Module:** `backend/engine/basicFallback.js`

Provides rule-based processing when AI analysis is unavailable or not configured.

This allows the application to retain a basic analysis capability without depending entirely on the external AI service.

## 5. API Architecture

The frontend communicates with the Express backend through HTTP API endpoints.

The main API operations are:

| Method | Endpoint | Responsibility |
|---|---|---|
| GET | `/api/health` | Checks backend health and configuration |
| POST | `/api/analyze` | Analyses the original project request |
| POST | `/api/clarify/followup` | Processes clarification answers |
| POST | `/api/recalculate` | Recalculates readiness and missing decisions |
| POST | `/api/proposal` | Generates and checks proposal content |

These endpoints provide the communication layer between the user interface and backend processing modules.

## 6. End-to-End Requirement Analysis Workflow

The main requirement analysis workflow follows these steps:

1. **Input:** The user enters a client project request through the React frontend.
2. **API communication:** The frontend submits the request to the Express backend.
3. **AI extraction:** Gemini performs structured natural-language extraction when available.
4. **Verification:** Extracted information is checked by the deterministic verification engine.
5. **Evidence checking:** Supporting quotations are compared with the original request.
6. **Classification:** Information is organised according to its verification and completeness status.
7. **Missing-information detection:** Mandatory project decisions and unclear requirements are identified.
8. **Response:** Structured results are returned to the frontend.
9. **Review:** The user reviews the extracted information and unresolved decisions.

This workflow aims to keep the original request as the source of evidence for confirmed requirements.

## 7. Verification and Failure-Handling Workflow

BriefReady combines AI-assisted processing with additional reliability mechanisms.

The verification workflow includes:

- **Structured extraction:** Gemini produces organised requirement information.
- **Deterministic verification:** JavaScript checks supporting quotations against the original request.
- **Retry handling:** Items that fail quotation verification can be retried once.
- **Needs Review classification:** Items that continue to fail verification are not treated as Confirmed.
- **Basic Mode:** Rule-based processing provides an alternative when the AI service is unavailable or not configured.

This approach reduces dependence on unverified AI-generated information.

## 8. Deployment Architecture

BriefReady is deployed using Vercel.

The repository includes configuration for serving the frontend and routing API requests.

The deployment arrangement is:

- The React/Vite frontend is built into `frontend/dist`.
- The API is routed through `api/index.js`.
- Vercel serves the frontend and handles requests under `/api/*`.
- Environment variables provide deployment configuration and external service credentials.
- Secret credentials are kept outside the public source repository.

**Live application:** https://briefready-6i6w.vercel.app/

**Source repository:** https://github.com/harshi-coding/Briefready

## 9. Architecture Design Principles

The system follows five main design principles.

### 9.1 Grounded Information

Requirements should not be presented as confirmed without appropriate supporting evidence from the original client request.

### 9.2 Human Oversight

Users remain responsible for reviewing generated information and confirming unresolved decisions with clients.

### 9.3 Separation of Information

Information extracted from the original request should remain distinguishable from information introduced through later clarification answers or user additions.

### 9.4 Resilience

The application includes a rule-based alternative when the external AI service is unavailable.

### 9.5 Modularity

Requirement verification, scoring, missing-decision detection and proposal checking are separated into dedicated backend modules.

This organisation makes individual responsibilities easier to understand, test and maintain.

## 10. Architectural Limitations

The architecture has several limitations:

- AI-generated interpretations may still contain errors and require human review.
- Rule-based extraction may not recognise every possible natural-language expression.
- Deterministic quotation verification cannot guarantee that an interpretation is semantically correct.
- The mandatory checklist cannot cover every possible project-specific decision.
- External AI service availability may affect AI-powered analysis.
- Automated verification cannot replace agreement between a client and freelancer.

## 11. Conclusion

BriefReady uses a modular React and Express architecture supported by Google Gemini and deterministic JavaScript processing.

Its key architectural decision is the separation of AI-assisted requirement extraction from quotation verification and project-readiness evaluation.

By combining structured extraction, evidence checking, clarification workflows and rule-based fallback processing, BriefReady aims to make client requirements more transparent and reduce misunderstandings before development begins.

---

**BriefReady — Clarify first. Build with confidence.**
