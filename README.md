# BriefReady — Client Requirement Clarification Platform

BriefReady transforms messy, ambiguous client project inquiries into verified briefs, risk-ranked clarification questions, and code-checked proposals—without inventing facts, dates, budgets, or scope.

## Core Philosophy

1. **Zero Invented Facts**: Nothing is shown as `Confirmed` unless the client wrote it in the original request **and** deterministic backend JavaScript verifies the exact substring quote (with normalized whitespace, case, and smart quotes) and confirms that numbers, dates, and proper names in the summary appear in that quote.
2. **Three Status Labels + Conflict Warning**:
   - `Confirmed` — clearly stated with a code-verified exact quote.
   - `Unclear` — vague terms (`modern`, `simple`, `ASAP`, `soon`, `cheap`, `flexible`, etc.) highlighted in context, never guessed.
   - `Missing` — mandatory project decisions never mentioned (no quote exists).
   - `Conflict warning` — separate banner surfacing contradictions (e.g. `"simple"` vs `ordering, chat and payments`).
3. **Strict Separation of User Additions**: Answers from clarification questions or keyword edits live in `"Added by user, not in the original request"` and are never mixed into client-confirmed quotes.
4. **Role Toggle (`Freelancer` | `Client`)**: Adjusts question, brief, and proposal framing while keeping extracted quotes and deterministic verification identical.
5. **Stateless Session**: Requests are never stored on the server.

## Monorepo Structure

```text
/
├── backend/
│   ├── engine/
│   │   ├── verifier.js         # Deterministic quote substring + grounding verifier
│   │   ├── checklist.js        # 5 mandatory missing-decision checks
│   │   ├── scoring.js          # Deterministic readiness score & risk-tier ranking
│   │   ├── proposalChecker.js  # Strips unsupported dates, numbers, currency, names, promises
│   │   └── basicFallback.js    # Rule-based Fallback 3 when LLM is unavailable
│   ├── services/
│   │   └── llmService.js       # Gemini API structured JSON integration
│   ├── tests/
│   │   └── engine.test.js      # Vitest unit tests
│   ├── server.js               # Express API
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── api/client.js
│   │   ├── components/
│   │   │   ├── Header.jsx
│   │   │   ├── PasteScreen.jsx
│   │   │   ├── ReviewScreen.jsx
│   │   │   ├── ClarifyScreen.jsx
│   │   │   ├── BriefScreen.jsx
│   │   │   └── ProposalScreen.jsx
│   │   ├── App.jsx
│   │   └── index.css
│   ├── vercel.json
│   └── .env.example
└── README.md
```

## 3-Tier Verification Fallback Pipeline

1. **Tier 1 (Gemini Structured Output)**: Calls `gemini-2.5-flash` (configurable via `GEMINI_MODEL`) with strict JSON schema.
2. **Fallback 1 (Retry Once)**: Re-prompts Gemini only for items whose quotes failed verification, asking for exact verbatim substrings.
3. **Fallback 2 (`Needs review`)**: Any item that still fails verification is never marked `Confirmed`; it becomes `Needs review` with its closest matching snippet in the original text.
4. **Fallback 3 (`Basic Mode`)**: If `GEMINI_API_KEY` is missing or the API errors/times out, runs deterministic rule-based extraction (`basicFallback.js`) and displays a **Basic Mode (Rule-Based)** banner.

## Local Setup & Run Commands

### 1. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
# Optionally set GEMINI_API_KEY in .env (omit to test Basic Mode)
npm install
npm test
npm start
```
Backend runs on `http://localhost:5000`.

### 2. Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Frontend runs on `http://localhost:5173`.

## Deployment

### Backend on Render
- Create a **Web Service** pointing to the `/backend` root directory.
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Environment Variables**:
  - `GEMINI_API_KEY`: Your Google Gemini API key (optional; Basic Mode runs if omitted)
  - `GEMINI_MODEL`: `gemini-2.5-flash`
  - `FRONTEND_URL`: Your deployed Vercel frontend URL (e.g. `https://briefready.vercel.app`)

### Frontend on Vercel
- Import the repository and set the **Root Directory** to `frontend`.
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_API_URL`: Your deployed Render backend URL (e.g. `https://briefready-api.onrender.com`)
