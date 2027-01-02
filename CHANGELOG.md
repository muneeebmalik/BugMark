# Changelog

## 1.3.1 - 2027-01-02
- Extension: reports are built complete (video and picked element
  included) before sending, storage-full failures are reported plainly,
  and the API URL now starts empty instead of pointing at localhost, so
  a fresh install queues reports until the user sets their backend.
- Backend: bug access is scoped by tenant, identity matched on email,
  redaction strips bearer tokens and URL passwords properly, and the
  Docker image refuses to start without a real secret.
- Cleanup: audit and research notes moved out of the repo, dead code
  and dead CSS selectors removed, versions aligned at 1.3.1.

## 1.2.0 — 2027-01-01 (senior audit pass)
- Backend: rate limits (create/register/login-failures), JWT iss/aud/iat/jti/tv
  with revocation, PBKDF2 600k, email normalization, authz on modify/delete,
  comment author from JWT, pageUrl/log validation + secret redaction,
  pagination + summary list payload, security headers, structured logging,
  optimistic-concurrency version, 64-bit bug ids with collision retry,
  indexed SQLite columns + migration, /api/v1 aliases.
- Dashboard: fixed broken default API URL, removed inline onclick + CSP,
  skip link/aria modals/focus styles/reduced motion, CSV formula guard,
  JSON backup/restore, sample-data badge, honest demo labels, Smart Insights
  (not "AI"), sync merge by updatedAt/version, render-active-page only,
  board drag-and-drop, calendar month navigation, keyboard shortcuts (C, /),
  source split into src/modules/ with scripts/build.js.
- Extension 1.3.0: least-privilege (optional webRequest/host, no
  <all_urls>, no always-on content script), sensitive-site log skip,
  URL/console redaction, offline queue backoff + dead-letter.
- Tests: 15 frontend + 10 backend.

## 1.1.0 and earlier
- Extension capture/annotate, dashboard workspaces/projects/team, analytics,
  FastAPI backend with JWT, guest reporter, smart triage heuristics.

