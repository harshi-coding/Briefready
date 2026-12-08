# BriefReady

Turn unclear client requests into clear, reviewable project briefs.

**Live Website:** https://briefready-6i6w.vercel.app/
**Source Code:** https://github.com/harshi-coding/Briefready

BriefReady helps freelancers and small teams clarify project requirements before work begins. It analyses a client's project request, separates confirmed information from unclear wording and missing decisions, and helps prepare a brief and questions for the client.

Built by Team BYTE BOSS for CodeAstra India 2026, Round 2 (The Build).

## 1. Problem

Freelancers and small teams often receive project requests through chats or emails. These requests may leave important details unspecified, such as:

- Number of pages or screens
- Required features and workflows
- Who is responsible for providing content and assets
- Deadlines and launch dates
- What counts as a completed project

Making assumptions about these details can lead to misunderstandings, scope changes and disagreements between clients and developers.

## 2. Solution

BriefReady turns a pasted client request into a structured project review. Instead of silently filling in missing information, it helps users identify what the client actually stated and what still needs clarification.

Core rule: an assumption is never shown as a fact. Every Confirmed item carries an exact quote, and code checks that the quote exists in the request.

## 3. Main Features

- **Requirement analysis:** extracts deliverables, features, constraints, dates and responsibilities from the original request.
- **Quote verification:** checks every supporting quotation against the original request before an item can be Confirmed.
- **Three requirement statuses:** separates Confirmed, Unclear and Missing information.
- **Vague-term detection:** shows expressions such as "modern", "simple" and "ASAP" in context and never replaces them with a guess.
- **Missing-decision checklist:** checks page count, content ownership, feature workflow, launch date and definition of done.
- **Readiness score:** two values, "Confirmed by client" and "Answered, awaiting client confirmation", so freelancer answers are never counted as client-confirmed.
- **Risk-ranked questions:** prioritises clarification questions, with tap-to-answer options, "Write your own answer" and one follow-up round.
- **Added by user section:** answers and edits are kept separate from the client's original words.
- **Conflict warning:** flags statements that may contradict each other.
- **Editable project brief and checklist:** quote-backed rows, with unresolved details marked "To be confirmed".
- **Proposal generation:** builds proposal drafts (Formal SOW, Client Email, Executive Brief) from verified items and fixed wording, then checks them for unsupported dates, numbers and promises.
- **Basic Mode:** rule-based analysis when Gemini is unavailable or not configured, with a visible banner.
- **Role selection:** Freelancer and Client views change wording only; quotes and verification stay the same.

## 4. How It Works

1. The user pastes the client's original project request (up to 4000 characters) or loads the built-in example.
2. BriefReady analyses the request.
3. Extracted requirements are checked against the original wording.
4. The review shows confirmed requirements, unclear wording and missing decisions.
5. The user can answer clarification questions and add information.
6. BriefReady prepares an editable project brief, checklist, questions and proposal.
7. The user reviews and copies the outputs to send to the client.

The original request remains the reference for checking extracted information. User-provided additions are kept separate from information confirmed by the original request.

## 5. Technology Stack

| Area | Technology |
| --- | --- |
| Frontend | React 19 |
| Frontend tooling | Vite 6 |
| Styling | Tailwind CSS 4 |
| Backend | Node.js and Express 4 |
| AI integration | Google Gemini through @google/genai |
| Verification and business rules | JavaScript |
| Backend testing framework | Vitest |
| Deployment | Vercel (frontend) and Render (backend) |

## 6. Technical Architecture

BriefReady uses a frontend and backend architecture.

**Frontend.** The React application provides the interface for entering project requests, reviewing the analysis, answering clarification questions and editing generated outputs. It never holds the AI key.

**Backend.** The Express backend handles analysis, verification, scoring, clarification and proposal requests.

Important backend modules:

- `engine/verifier.js`: checks extracted quotations against the original request and validates relevant details in summaries.
- `engine/checklist.js`: evaluates five mandatory project decisions.
- `engine/scoring.js`: calculates readiness scores and ranks questions by risk.
- `engine/proposalChecker.js`: checks proposal drafts and removes unsupported claims.
- `engine/basicFallback.js`: provides rule-based analysis without the AI service.
- `services/llmService.js`: handles Google Gemini integration.

**API endpoints**

| Endpoint | Purpose |
| --- | --- |
| GET /api/health | Checks backend availability and AI configuration |
| POST /api/analyze | Analyses the original project request |
| POST /api/clarify/followup | Evaluates clarification answers |
| POST /api/recalculate | Recalculates missing decisions and readiness score |
| POST /api/proposal | Generates and checks a proposal draft |

## 7. Quote Verification and AI Fallback

BriefReady uses AI-assisted extraction together with deterministic JavaScript verification. The verification code uses no AI and no network.

1. **AI extraction:** Gemini analyses the request and returns structured information.
2. **Quote verification:** the backend checks that each supporting quotation exists in the original request (case, spacing and curly quotes are normalised).
3. **Grounding checks:** numbers, dates and names in an item's summary must also appear in its quotation.
4. **Retry:** failed quotation checks are retried once through Gemini.
5. **Needs review:** items that still fail verification are never treated as Confirmed.
6. **Basic Mode:** if Gemini is not configured or fails, the backend uses rule-based analysis.

This approach is designed to reduce unsupported assumptions and keep unresolved requirements visible to the user.

## 8. Run Locally

**Prerequisites:** Node.js, npm, and a Google Gemini API key (optional; Basic Mode works without one).

**Start the backend**

```bash
cd backend
npm install
```

Create a `.env` file using `.env.example` as a reference:

```
PORT=5000
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=your_model_here
GEMINI_FALLBACK_MODEL=your_optional_fallback_model_here
FRONTEND_URL=http://localhost:5173
```

Do not commit your real `.env` file or API key. Then run:

```bash
npm start
```

The backend runs at http://localhost:5000.

**Start the frontend** (in a second terminal)

```bash
cd frontend
npm install
```

Create a `.env` file using the frontend `.env.example`:

```
VITE_API_URL=http://localhost:5000
```

```bash
npm run dev
```

Open the local Vite URL shown in your terminal, normally http://localhost:5173.

## 9. Testing

The backend uses Vitest.

```bash
cd backend
npm install
npm test
```

Result: 1 test file, 16 tests, 16 passed. These tests cover the backend checking logic (verification, checklist, scoring, proposal checks and fallback). They do not cover the full browser interface.

Build the frontend from the repository root:

```bash
npm run build
```

User feedback: 9 people tried the live site without help and answered a five-question form on 7 December 2026. 6 reached the review screen easily and 3 with difficulty; 6 would use it on a real client request and 3 said maybe. Part of this feedback was collected while the AI model was failing, so it mostly reflects Basic Mode. Details and known issues are in `docs/TESTING.md`.

## 10. Deployment

- The React frontend runs on Vercel.
- The Express API runs on Render (free instance), so the first request after a quiet period can take up to a minute. The interface shows a "waking up the server" message.
- The Gemini API key and model name are set as environment variables on the server and are never committed.
- The repository also contains a Vercel configuration (`vercel.json` and `api/index.js`) for single-project deployment. The live site does not depend on it.

## 11. Privacy and Responsible Design

BriefReady is designed to support human review rather than make project decisions on behalf of users.

- Users provide only the project request they want analysed.
- The backend does not intentionally persist submitted request text.
- When Gemini is configured, request text is sent to the external AI service for analysis. Users are asked not to paste sensitive details.
- API credentials are stored in server environment variables, not in the repository.
- Unclear or missing requirements stay visible for human clarification.
- AI-generated content should be reviewed before it is shared with a client.

See `docs/PRIVACY_AND_RESPONSIBLE_DESIGN.md` for further details.

## 12. External Services and AI Disclosure

**Runtime AI:** Google Gemini API (gemini-3.5-flash-lite, set by the `GEMINI_MODEL` variable) through the `@google/genai` SDK analyses each pasted request. No datasets are used and no model is trained.

**AI tools used to build the project**

- Google Antigravity (Gemini): frontend, backend, features, debugging and code generation
- Claude: AI-assisted development and coding support
- ChatGPT: project planning, technical guidance, prompt development, troubleshooting and documentation support
- Google AI Studio: Gemini API key and experimentation

The team defined the problem, requirements and workflow, wrote the prompts that guided the tools, reviewed outputs, made product decisions, tested the product, collected feedback, managed the repository and deployment, and prepared the documentation.

**Libraries:** React, Vite, Tailwind CSS, lucide-react, Express, cors, dotenv, @google/genai and Vitest. Versions are in the package files.

## 13. Team Contributions

- **R Harshitha (GitHub: harshi-coding):** research, product idea and plan, prompts used to build the product, testing, feedback collection and documentation.
- **Aadesh RK (GitHub: Aadesh-rk):** built the frontend, backend and Gemini integration using AI tools.
- **Shared:** repository management, deployment and submission.

Both members have commits under their own GitHub accounts. More detail is in `docs/CONTRIBUTIONS.md`.

## 14. Known Limitations

- The first request after idle can take up to a minute, because the free Render server sleeps.
- Basic Mode finds less than the AI, and no backup AI model is configured yet.
- The AI can give a real quote the wrong label, so users must review every label.
- Proposal text reuses the client's exact words and can read awkwardly in the first person; the user can edit it before copying.
- Automated tests cover backend logic, not the full browser interface.
- Feedback comes from 9 people and was partly collected while the AI model was failing.
- Nothing is saved between sessions, by design.
- Automated checks cannot replace direct agreement between a client and a project builder.

## 15. Round 3 Plan

1. **Shareable client answer link:** the client answers the clarification questions through a link with no sign-up and returns a short reply code. Those answers are marked client-confirmed. Questions travel inside the link, so no request text is stored on the server.
2. **Project-type checklists:** detects website, logo, video, app or document requests and uses a matching Missing decisions list and question templates, with tests for each type.
3. **Scope-creep guard:** compares a later client message with the agreed brief and flags what falls outside scope, with an exact quote from the new message checked by the same verification code, and drafts a polite reply.

*BriefReady: Clarify first. Build with confidence.*
