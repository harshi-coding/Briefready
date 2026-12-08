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

**Backend.** The Express backend handles analysis, verification,
