# Holocron PS1 — Frontend (`web/`)

Responsive React + TypeScript + Vite interface for the Holocron Adaptive CP Learning Path.

## Prerequisites

- Node.js 22+
- Local API server running from `holocron-ps1/`:
  ```sh
  node api/server.mjs
  ```

## Setup & Commands

Run all commands inside `holocron-ps1/web/`:

```sh
# 1. Install dependencies
npm install

# 2. Optional: configure Google Sign-In (OAuth 2.0 / OIDC)
cp .env.example .env
# Edit .env and set VITE_GOOGLE_CLIENT_ID=<your-google-web-client-id>

# 3. Start development server (proxies /api -> http://127.0.0.1:8787)
npm run dev

# 4. Type-check and build for production
npm run build

# 5. Preview production build
npm run preview
```

## Features Implemented

- **First-screen answer to "What should I practice next, and why?"**: Highlights Stage 1 of the adaptive plan alongside the evidence-based diagnosis.
- **Codeforces handle lookup**: Handle validation after interaction, Analyze, Refresh, and Try demo actions, with graceful handling for loading, invalid handles, offline API, 501 live-import pending, and empty/new learner states.
- **Interactive Prerequisite Graph + Accessible List**: SVG DAG with topological layout, keyboard navigation (`Tab` / `Enter` / `Space`), and an accessible list toggle. Selecting a concept shows solve rate, retry count, pending/unresolved 7d+ count, and estimated retry span.
- **3-Stage Practice Plan & Matched Comparison**: Renders clickable problem links when `url` is present and explicit non-link demo tasks when `url` is `null`. Keeps `null` comparison deltas distinct from `0 pp`.
- **Synthetic Demo Replay**: Visible `Synthetic demo` badge with `Reset`, `Replay three solves`, and `Replay three unsuccessful attempts` controls (hidden on real profiles).
- **Google Sign-In (OIDC)**: Industry-standard Google Identity Services integration in the header, ready for backend ID-token verification.

## Backend Integration Audit

See [`INTEGRATION_AUDIT.md`](./INTEGRATION_AUDIT.md) for the complete API contract, Google Auth verification endpoints, and integration checklist.

## Remaining Gaps

- `GET /api/profile?handle=...` currently returns `501` in the starter API until backend Codeforces import is merged.
- Backend Google ID token verification (`POST /api/auth/google`, `GET /api/auth/session`, `POST /api/auth/logout`) is optional/pending; until implemented, Google Sign-In decodes the OIDC JWT client-side and marks the session as `OIDC` rather than `Verified`.
