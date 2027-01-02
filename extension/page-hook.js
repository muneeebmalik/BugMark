// page-hook.js — BugMark
// Runs in the page context to capture console errors and uncaught
// exceptions, forwarding them to content.js via postMessage.
// Messages are redacted here, before they leave the page context, and
// posted to this page's own origin only. They used to go out with "*",
// so every script on the page could read console errors (secrets and
// all) before the extension got a chance to clean them.
(function () {
  if (window.__bugmarkHooked) return;
  window.__bugmarkHooked = true;

  function clean(message) {
    if (globalThis.BugMarkPrivacy) return globalThis.BugMarkPrivacy.redact(message);
    // privacy.js did not load. Withhold the message rather than
    // forwarding something we could not clean.
    return "[console message withheld: redaction unavailable]";
  }

  function send(level, args) {
    try {
      if (!location.origin || location.origin === "null") return;
      const message = clean(args.map((a) => {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === "object") { try { return JSON.stringify(a); } catch { return String(a); } }
        return String(a);
      }).join(" ")).slice(0, 1000);
      window.postMessage({ __bugmark: true, level, message,
        timestamp: new Date().toISOString() }, location.origin);
    } catch { /* never break the host page */ }
  }

  const originalError = console.error;
  console.error = function (...args) { send("error", args); originalError.apply(console, args); };
  const originalWarn = console.warn;
  console.warn = function (...args) { send("warn", args); originalWarn.apply(console, args); };

  window.addEventListener("error", (e) =>
    send("error", [`Uncaught: ${e.message} (${e.filename}:${e.lineno})`]));
  window.addEventListener("unhandledrejection", (e) =>
    send("error", [`Unhandled rejection: ${e.reason}`]));
})();
