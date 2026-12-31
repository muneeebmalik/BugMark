// page-hook.js — BugMark
// Runs in the page context to capture console errors and uncaught
// exceptions, forwarding them to content.js via postMessage.
(function () {
  if (window.__bugmarkHooked) return;
  window.__bugmarkHooked = true;

  function send(level, args) {
    try {
      const message = args.map((a) => {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === "object") { try { return JSON.stringify(a); } catch { return String(a); } }
        return String(a);
      }).join(" ").slice(0, 1000);
      window.postMessage({ __bugmark: true, level, message,
        timestamp: new Date().toISOString() }, "*");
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
