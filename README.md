# GuardianGate — Google Cloud Storage Support Governance

Real-time AI Governance & Customer Experience Score (CES) workspace for Google Cloud Storage (GCS) technical support teams, powered by `gemini-3.5-flash-lite` and grounded in official `cloud.google.com/storage/docs` guidance.

## Interfaces
- `/` — **Agent Service Console**: Live Web Chat & Email-to-Case inbox, **CES (1–100%) Analyzer**, **Always-Visible 5-Parameter Governance Checklist + Additional Checks** (including internal `go/` / `b/` / `g3doc` link detection and Secrets/Leakage scan), `Checks: ON / OFF` toggle, and **Precedent Finder**.
- `/customer` — **Customer Support Center**: Customer-facing support request & live chat interface synced over Server-Sent Events (`/api/live-cases?stream=1`).
- `/llm-assist` — **LLM Assist (internal AI assistant)**: Simulates Google's unguarded internal AI assistant for side-by-side copy-paste demos (`/gemini` redirects here).
- `/framework` & `/matrix` — Governance architecture overview and trap coverage matrix.

## Environment Setup
Create `.env.local` in `team12/`:
```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Run the development server:
```bash
npm install
npm run dev
```

## Live Demo Scripts
See [DEMO_SCRIPT_README.md](./DEMO_SCRIPT_README.md) for the complete 3-tab demo walkthrough and copy-paste scripts for both **Uniform Bucket-Level Access (UBLA)** and **Bucket Lock (WORM Retention)**.
