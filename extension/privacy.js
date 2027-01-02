// privacy.js — BugMark extension
// Shared by the background worker, content script, page hook and the
// annotate page so every copy of a report is cleaned the same way.
// Keep the patterns in step with backend/app/schemas.py redact().
(function (root) {
  "use strict";

  const SENSITIVE_KEYS =
    "access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|" +
    "api[_-]?key|client[_-]?secret|password|passwd|pwd|secret|token|" +
    "authorization|cookie|session(?:id)?|private[_-]?key";

  const RULES = [
    // Authorization: Bearer <token> / Basic <base64> / raw value.
    // The old pattern stopped after the word Bearer and left the token.
    [/\b(authorization\s*[:=]\s*)(?:bearer|basic|token)?\s*[^\s,;]+/gi,
      "$1[redacted]"],
    [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [redacted]"],
    // Cookie / Set-Cookie headers carry the whole session in one value.
    [/\b((?:set-)?cookie\s*[:=]\s*)[^\r\n]+/gi, "$1[redacted]"],
    // https://user:password@host
    [/(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s:]+:[^/@\s]+@/gi, "$1[redacted]@"],
    // OAuth / signed-URL query params. "code" only counts in a URL query,
    // so a plain "code=500" in a log line is left alone.
    [/([?&](?:code|access_token|refresh_token|id_token|token|api_key|apikey|key|secret|password|auth|signature|sig|x-amz-signature)=)[^&#\s]+/gi,
      "$1[redacted]"],
    // JSON style: {"password": "hunter2"} or 'token': 'abc'
    [new RegExp(`(["']?(?:${SENSITIVE_KEYS})["']?\\s*:\\s*)(["'])[^"']*\\2`, "gi"),
      "$1$2[redacted]$2"],
    // key=value, key: value, key value (value may be quoted)
    [new RegExp(`\\b((?:${SENSITIVE_KEYS})\\s*[:=]\\s*)(["']?)[^\\s&;,\\]"']+\\2`, "gi"),
      "$1$2[redacted]$2"],
    // Space separated, but only for keys that are rarely plain nouns,
    // so "token count is 3" in a log line survives.
    [/\b((?:password|passwd|pwd|secret|api[_-]?key|client[_-]?secret)\s+)(["']?)[^\s&;,\]"']+\2/gi,
      "$1$2[redacted]$2"],
    // Well-known token shapes, wherever they turn up.
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[redacted]"],
    [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, "[redacted]"],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, "[redacted]"],
    [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, "[redacted]"],
    [/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]"],
    [/\bsk-[A-Za-z0-9_-]{20,}\b/g, "[redacted]"],
  ];

  function redact(text) {
    let out = String(text ?? "");
    for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
    return out;
  }

  // Text for a picked element. Form values are never read: a password
  // field has no innerText, so the old `innerText || value` fallback
  // copied the typed password straight into the report.
  function safeElementText(el) {
    if (!el) return "";
    const tag = String(el.tagName || "").toLowerCase();
    const type = String(el.type || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") {
      return type === "password" ? "[password field]" : `[${tag} field]`;
    }
    if (el.isContentEditable) return "[editable field]";
    return redact(String(el.innerText || el.textContent || "").trim()).slice(0, 200);
  }

  const api = { redact, safeElementText };
  root.BugMarkPrivacy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
