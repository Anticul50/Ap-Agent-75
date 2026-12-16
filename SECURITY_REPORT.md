# SECURITY REPORT — AP AGENT & AP INTELLIGENCE SDK

**Audit Date:** 2026-12-13  
**Reviewed Surfaces:** Express API endpoints (`server.ts`), WebSocket Live relay (`/ws/live`), prompt quarantine (`src/sdk/security-cost-guard.ts`), monthly API budget guardrails, client cryptography (`src/lib/tink-crypto.ts`), Google Workspace OAuth routes, and Firebase Firestore rules (`firestore.rules`).

---

## 1. Security Controls Verified & Remediated

### A. Server-Side Request Forgery (SSRF) Hardening on Web Crawling (`/api/audit-url` & Web Reader)
- **Issue Found:** `/api/audit-url` previously passed user-submitted URLs directly to `fetch()`, allowing internal loopback, private RFC1918 networks, or cloud metadata endpoints to be queried.
- **Fix Implemented:** Exported `isSafePublicHttpUrl()` and added redirect-checking `safeFetchPublicUrl()` (`src/lib/web-search.server.ts`) rejecting `http://127.*`, `10.*`, `192.168.*`, `172.16-31.*`, `100.64-127.*`, `169.254.*`, `localhost`, `.internal`, `.local`, `metadata.google.internal`, and IPv6 loopback/ULA addresses both initially and across up to 3 redirect hops.
- **Live Verification:** Confirmed HTTP `400` rejection for `http://127.0.0.1:3000/api/sdk/manifest` and `http://169.254.169.254/latest/meta-data/`.

### B. Prompt-Injection Quarantine & Untrusted Data Delimiting
- **Control:** `guardUntrustedContent()` normalizes NFKC Unicode, strips zero-width and bidirectional override characters (`\u200B-\u200F`, `\u202A-\u202E`, `\u2066-\u2069`, `\uFEFF`), neutralizes English & Romanian instruction override/secret-exfiltration/script patterns, detects base64-encoded injection cues, and wraps flagged content in `<external_untrusted_data policy="data_only_no_tool_trigger">`.
- **WebSocket Context Protection:** `/ws/live` sanitizes client-supplied `memory`, `tasks`, `reminders`, and `routines` arrays with `guardUntrustedContent()` and drops frames larger than `2 MB`.

### C. Persistent Monthly API Cost Guardrails (`10 EUR` Default / `20 EUR` Max Approved)
- **Issue Found:** Previous runtime budget defaulted to `10 EUR/day` solely in memory (lost on server restart).
- **Fix Implemented:** Rebuilt `CostBudgetGuard` around:
  - **Default runtime monthly ceiling:** `10 EUR/month`.
  - **Maximum extended ceiling:** `20 EUR/month`, requiring explicit user approval via `approveMonthlyCeiling(targetEur, true)` or `POST /api/sdk/budget` (unapproved requests return HTTP `400`).
  - **Per-task cap (`0.25 EUR`) & per-agent daily cap (`1.5 EUR`)**.
  - **Persistent disk ledger:** Saved safely under `.ap-agent-data/budget-ledger.json` via Node ESM built-in `fs` so spend survives server restarts.
  - **Separate development reference:** `devCloudBudgetEur: 300` clearly separated from runtime inference caps.
  - **Duplicate query throttling:** `ResearchRateLimiter` prevents autonomous search loops from re-running identical Hunter queries inside a 12-second cooldown (returns HTTP `429`).

### D. Privacy Redaction & Encrypted Exports
- `sanitizeForAi()` strips Romanian CNP, phone numbers, email addresses, IBANs, and user-defined blocked terms before outgoing LLM requests unless explicitly permitted.
- `tinkAeadEncrypt()` / `tinkAeadDecrypt()` provide real Web Crypto AES-256-GCM authenticated encryption with PBKDF2-HMAC-SHA256 (120,000 iterations) and context-bound Associated Data (verified tampered AAD rejection in automated tests).

### E. Google Workspace OAuth & Firestore Security Rules
- **Workspace Routes (`/api/workspace/*`):** Strictly require client-supplied OAuth `Bearer` tokens (`HTTP 401` when missing) and validate email recipients/ISO timestamps before issuing Gmail/Calendar REST calls. Zero OAuth client secrets are stored on server.
- **Firestore (`firestore.rules`):** Default-deny fallback at root; per-user subtrees enforce `isOwner(userId)` (`request.auth != null && request.auth.uid == userId`), immutable `ownerId` checks, schema validation on tasks/memories/edges/routines/reminders/conversations, and `allow list: if false` on `/users/{userId}` collection listing.

---

## 2. Residual Recommendations

1. Deploy `ws` override (`>=8.23.0`) consistently for any nested lockfile resolution (`bun update ws`).
2. When packaging the native Android (`OpenPhoneUse` / ADK) app, run `tink-android` Keystore-backed keys rather than passphrase-only keys and audit Accessibility permissions via Play Store policy compliance.
3. Add authentication middleware if exposing `server.ts` directly on the public internet outside authenticated AI Studio / reverse-proxy hosting.
