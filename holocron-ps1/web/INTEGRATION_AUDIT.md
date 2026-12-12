# Frontend-to-Backend Integration Audit Report (`web/`)

**Scope:** Integration contract between `holocron-ps1/web/` (Frontend — Debadrita) and `holocron-ps1/api/` (Backend — Kartik) + `holocron-ps1/engine/` (Engine — Aryan).
**Status:** Frontend production build verified; tested against `api/server.mjs` demo endpoints. Live profile & backend auth endpoints are ready for drop-in integration.

---

## 1. Network & Proxy Topology

- **Frontend Dev Server:** `http://localhost:5173` (Vite)
- **Backend API Target:** `http://127.0.0.1:8787` (`node api/server.mjs`)
- **Vite Proxy (`web/vite.config.ts`):** All requests to `/api/*` are proxied to `http://127.0.0.1:8787` with `changeOrigin: true`.
- **Production Deployment Note:** Serve the built `web/dist/` static bundle behind the same origin as `/api/*` (or configure reverse-proxy routing for `/api/*` -> `127.0.0.1:8787` with `credentials: 'include'` support if cookies are used).

---

## 2. HTTP Endpoints Consumed by Frontend

### 2.1 `GET /api/demo?scenario=baseline|progress|struggle`
- **Used by:** `fetchDemoReport()` in `web/src/services/api.ts`
- **Status:** Active in starter `api/server.mjs`
- **Expected Response (`200 OK`):** `AnalysisReport` JSON (see Section 3).
- **Error Handling:** `400 Bad Request` with `{ "error": "..." }` for unknown scenarios.

### 2.2 `GET /api/profile?handle=<NAME>[&offline=1]`
- **Used by:** `fetchProfileReport()` in `web/src/services/api.ts`
- **Offline Cache Support (`offline=1`):** For previously analyzed handles (tracked client-side in `localStorage`), the frontend supports requesting `/api/profile?handle=<NAME>&offline=1` via the **"View offline snapshot"** button or **"Load cached snapshot (offline=1)"** recovery button when live requests fail.
- **Current Starter Behavior:** Returns `501 Not Implemented` with `{ "error": "Live import is pending. Choose the labeled demo." }`.
- **Frontend Behavior on Error:**
  - `501`: Shows non-blocking info banner ("Live Codeforces import is pending") with a manual "Try synthetic demo" button. **Never** silently substitutes demo data for a live profile request.
  - `400` / `404`: Shows "Could not load that handle" with the server's `error` message.
  - `429` / `502` / `503` / `500`: Shows server error message with Retry/Offline Snapshot/Demo option.
  - Network unreachable: Shows "API server is unreachable" instructing the user to run `node api/server.mjs`.
- **Expected Success Response (`200 OK`):** Same `AnalysisReport` JSON shape as `/api/demo`, with:
  - `source`: `"codeforces"` (any value other than `"synthetic"` hides the demo replay controls and switches the banner to `"Live Codeforces profile"`).
  - `scenario`: `"live"` (or current mode string).
  - `meta` (optional): `{ stale?: boolean, asOf?: string | null, offline?: boolean, reason?: string | null }`. When `meta.stale` or `meta.offline` is `true`, the UI renders an offline/stale status banner displaying `meta.asOf`.

### 2.3 `GET /api/health`
- **Used by:** `fetchHealthStatus()` in `web/src/services/api.ts` (called on mount and Refresh).
- **Expected Response (`200 OK`):**
  ```json
  {
    "ok": true,
    "backend": { "ready": true },
    "engine": { "ready": true },
    "message": "Optional status note"
  }
  ```
  (Also accepts boolean `backend` / `engine` flags or `{ "status": "ok" }`. If `/api/health` returns `404` or `501`, the frontend displays `"API connected (/api/health pending)"`.)

### 2.4 Google Authentication Endpoints (Optional / Recommended for Backend)
Implemented in `web/src/services/googleAuth.ts` using **Google Identity Services (OIDC)**:

| Method & Path | Request | Expected Response | Notes |
| --- | --- | --- | --- |
| `POST /api/auth/google` | JSON `{ "credential": "<Google OIDC ID Token JWT>" }` | `200 OK` `{ "user": { "sub", "email", "name", "picture?", "givenName?" } }` + `Set-Cookie` (HttpOnly, SameSite=Lax) | Backend should verify `credential` using `google-auth-library` (`OAuth2Client.verifyIdToken`), check `aud === GOOGLE_CLIENT_ID`, `iss`, and `exp`. |
| `GET /api/auth/session` | Cookie (via `credentials: 'include'`) | `200 OK` `{ "user": { "sub", "email", "name", "picture?", "givenName?" } }` or `401` | Called on page load to restore verified session. |
| `POST /api/auth/logout` | Cookie (via `credentials: 'include'`) | `200 OK` or `204 No Content` | Clears session cookie. |

**Graceful Fallback:** While `/api/auth/google` returns `404` or `501`, the frontend decodes the Google OIDC JWT client-side, stores non-sensitive profile fields in `sessionStorage`, and displays an `OIDC` badge (vs `Verified` once backend verification returns `200 OK`).

---

## 3. Data Contract (`AnalysisReport`) & UI Invariants

Defined in `web/src/types/report.ts` and aligned with `CONTRACT.md`:

```ts
interface AnalysisReport {
  handle: string
  source: string // 'synthetic' | 'codeforces'
  scenario: string // 'baseline' | 'progress' | 'struggle' | 'live'
  nodes: Array<{
    topic: string
    mastery: number | null // 0..100 or null when attempted === 0
    attempted: number
    solved: number
    successPct: number | null // 0..100 or null
    retries: number
    unresolved7d: number
    meanRetryMinutes: number | null // null if unavailable
  }>
  edges: Array<[prerequisite: string, target: string]>
  diagnosis: string
  evidence: string[]
  path: Array<{
    topic: string
    rating: number | null
    reason: string
    problems: Array<{
      id: string
      title: string
      topic: string
      rating: number | null
      url: string | null
      tags?: string[]
    }>
  }>
  comparison: {
    topic: string
    rating: number | null
    mode: string // 'practice' | 'contest'
    before: TopicStats
    after: TopicStats
    deltaPp: number | null // null when follow-up is insufficient
  } | null
}
```

### Key Frontend Invariants for Backend/Engine Authors
1. **Multi-node DAG ready:** `ConceptGraph.tsx` uses a topological-depth layout. When Aryan expands `engine/analyze.mjs` from 2 nodes to 8–12 topics, the SVG graph and accessible list will automatically lay out columns left-to-right. Keep `edges` acyclic (DAG).
2. **Null vs Zero:**
   - `deltaPp: null` renders `"Pending follow-up"`; `deltaPp: 0` renders `"0 pp"`.
   - `meanRetryMinutes: null` renders `"Unavailable"`; numeric values render `"~X min"` under the label **"Estimated retry span"** (never exact solve time).
   - `problems[].url: null` renders a non-clickable task card (`Demo task · no link`); non-null URLs render `<a target="_blank" rel="noopener noreferrer">`.
3. **Replay Controls:** Strictly gated on `report.source === 'synthetic'`. Real profiles (`source === 'codeforces'`) will never show replay buttons.
4. **No Frontend Analytics:** `web/` performs zero mastery or recommendation calculations; all values come directly from `/api/demo` or `/api/profile`.

---

## 4. Environment Variables (`web/.env`)

- `VITE_GOOGLE_CLIENT_ID`: Google Cloud OAuth 2.0 Web Client ID.
  - Authorized JavaScript origins must include `http://localhost:5173` (and any production/preview origin).
  - If unset, the header displays a `"Sign in with Google"` button that opens a setup guide modal without blocking app usage.

---

## 5. Verification Checklist

- [x] `npm run build` (`tsc -b && vite build`) passes with zero TypeScript or bundler errors.
- [x] `node --test shared/check.test.mjs` passes (4/4).
- [x] Verified live `/api/demo` (`baseline`, `progress`, `struggle`) and `/api/profile` (`501`) responses through the Vite `/api` proxy.
- [ ] Verify `GET /api/profile?handle=<real_handle>` once `feat/api` + `feat/engine` are merged.
- [ ] Verify `POST /api/auth/google` once backend OIDC token verification is added.
