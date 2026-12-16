# Security Summary & Audit Walkthrough

This walkthrough summarizes the security hardening and operational remediation completed across AP Agent and the headless `AP Intelligence SDK`.

## Key Hardening Implemented

1. **SSRF Prevention (`server.ts`, `src/lib/web-search.server.ts`)**
   - Added `isSafePublicHttpUrl()` and redirect-validating `safeFetchPublicUrl()` to `/api/audit-url` and web page fetchers.
   - Loopback (`127.0.0.1`, `[::1]`), RFC1918 LAN CIDRs, carrier-grade NAT (`100.64.0.0/10`), and cloud instance metadata (`169.254.169.254`, `metadata.google.internal`) URLs are blocked upfront and across HTTP redirects (`HTTP 400`).

2. **Untrusted Input Quarantine & WebSocket Hygiene (`src/sdk/security-cost-guard.ts`, `server.ts`)**
   - `guardUntrustedContent()` normalizes NFKC Unicode, strips hidden bidirectional/zero-width control characters, redacts prompt-override and secret-exfiltration attempts (including base64 markers), and encloses suspicious snippets inside `<external_untrusted_data policy="data_only_no_tool_trigger">`.
   - `/ws/live` validates message byte size (`<= 2 MB`), gates connections on active monthly budget availability, and sanitizes client context payloads (`memory`, `tasks`, `reminders`, `routines`) before injecting them into the session.

3. **Persistent Monthly Cost Ceiling (`src/sdk/security-cost-guard.ts`, `/api/sdk/budget`)**
   - Enforces a **`10 EUR/month` default runtime ceiling**, extendable up to **`20 EUR/month` maximum only with explicit user approval** (`approveMonthlyCeiling(targetEur, true)` or `POST /api/sdk/budget`).
   - Persists spend counters cleanly to `.ap-agent-data/budget-ledger.json` using Node ESM `process.getBuiltinModule("node:fs")` so limits survive process restarts.
   - Enforces per-task (`0.25 EUR`), per-agent daily (`1.5 EUR`), and repeat-research query rate limits (`12s` cooldown, HTTP `429`).

4. **Workspace OAuth, Local Crypto & Firestore Isolation**
   - `/api/workspace/*` strictly rejects calls missing an active Google OAuth Bearer token (`HTTP 401`).
   - `tinkAeadEncrypt` / `tinkAeadDecrypt` protect local bundles with AES-256-GCM + Associated Data authentication tags.
   - `firestore.rules` enforce authenticated owner-only access (`ownerId == request.auth.uid`) and disallow top-level user listing.

## PoC Verification

- **SSRF Blocked Live:**
  - `POST /api/audit-url` with `{"url":"http://127.0.0.1:3000/api/sdk/manifest"}` -> `HTTP 400` (`URL respins de politica anti-SSRF`).
  - `POST /api/audit-url` with `{"url":"http://169.254.169.254/latest/meta-data/"}` -> `HTTP 400` (`URL respins de politica anti-SSRF`).
- **Budget Approval Gate Live:**
  - `POST /api/sdk/budget` with `{"monthlyCeilingEur":18,"userApproved":false}` -> `HTTP 400` (requires explicit approval).
  - `POST /api/sdk/budget` with `{"monthlyCeilingEur":18,"userApproved":true}` -> `HTTP 200` (approved ceiling set to 18 EUR, capped at 20 EUR max; reset to 10 EUR default afterward).
- **Rate Limiter Live:**
  - Second rapid `POST /api/hunter/research` call with identical parameters -> `HTTP 429` (`rateLimited: true`).
- **Automated Suite (`npm test`):** `15 / 15` unit and operational scenario tests pass cleanly alongside `tsc --noEmit` and `vite build`.
