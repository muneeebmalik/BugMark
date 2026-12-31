
// ── Console error capture ─────────────────────────────────────
// Inject page-hook.js into the page context; it forwards console
// errors and uncaught exceptions back here via postMessage.
(function injectConsoleHook() {
  try {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("page-hook.js");
    (document.head || document.documentElement).appendChild(script);
    script.remove();
  } catch (e) { /* page may block injection; network logs still work */ }
})();

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data?.__bugmark) return;
  chrome.runtime.sendMessage({ type: "CONSOLE_LOG", entry: {
    level: event.data.level, message: event.data.message,
    timestamp: event.data.timestamp, pageUrl: location.href,
  }});
});

// ============================================================
// content.js — BugMark
// Injected into every webpage.
// Shows a drag-to-select overlay when user picks "Select Area".
// ============================================================

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === "START_SELECTION") {
    startAreaSelection(sendResponse);
    return true; // keep async channel open
  }
});

function startAreaSelection(sendResponse) {
  // Remove any existing overlay first (safety check)
  const existing = document.getElementById("bugmark-overlay-root");
  if (existing) existing.remove();

  // ── Create overlay container ──────────────────────────────
  const root = document.createElement("div");
  root.id = "bugmark-overlay-root";
  root.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    cursor: crosshair;
    user-select: none;
  `;

  // Dark dimming layer
  const dim = document.createElement("div");
  dim.style.cssText = `
    position: absolute;
    inset: 0;
    background: rgba(0,0,0,0.45);
    pointer-events: none;
  `;

  // Selection rectangle
  const selBox = document.createElement("div");
  selBox.style.cssText = `
    position: absolute;
    border: 2px solid #6366F1;
    background: rgba(99,102,241,0.08);
    box-shadow: 0 0 0 9999px rgba(0,0,0,0.45);
    display: none;
    pointer-events: none;
  `;

  // Top instruction label
  const label = document.createElement("div");
  label.innerText = "Drag to select the bug area";
  label.style.cssText = `
    position: absolute;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #6366F1;
    color: #fff;
    font: 600 13px/1 -apple-system, sans-serif;
    padding: 8px 18px;
    border-radius: 999px;
    letter-spacing: 0.2px;
    pointer-events: none;
    white-space: nowrap;
  `;

  // ESC hint
  const esc = document.createElement("div");
  esc.innerText = "ESC to cancel";
  esc.style.cssText = `
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(0,0,0,0.7);
    color: #fff;
    font: 12px -apple-system, sans-serif;
    padding: 5px 12px;
    border-radius: 999px;
    pointer-events: none;
  `;

  root.appendChild(dim);
  root.appendChild(selBox);
  root.appendChild(label);
  root.appendChild(esc);
  document.documentElement.appendChild(root);

  // ── Drag tracking ─────────────────────────────────────────
  let startX = 0, startY = 0, dragging = false;

  root.addEventListener("mousedown", function (e) {
    e.preventDefault();
    dragging  = true;
    startX    = e.clientX;
    startY    = e.clientY;

    selBox.style.display = "block";
    selBox.style.left    = startX + "px";
    selBox.style.top     = startY + "px";
    selBox.style.width   = "0px";
    selBox.style.height  = "0px";
  });

  root.addEventListener("mousemove", function (e) {
    if (!dragging) return;

    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);

    selBox.style.left   = x + "px";
    selBox.style.top    = y + "px";
    selBox.style.width  = w + "px";
    selBox.style.height = h + "px";
  });

  root.addEventListener("mouseup", function (e) {
    if (!dragging) return;
    dragging = false;

    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);

    if (w < 10 || h < 10) {
      cleanup();
      sendResponse({ success: false, cancelled: true });
      return;
    }

    // Remove overlay FIRST so it doesn't appear in the screenshot
    cleanup();

    // Wait 2 frames for the browser to repaint without the overlay,
    // then send coordinates so popup.js can call captureVisibleTab
    const dpr = window.devicePixelRatio || 1;
    setTimeout(() => {
      sendResponse({
        success: true,
        region: {
          x: Math.round(x * dpr),
          y: Math.round(y * dpr),
          width:  Math.round(w * dpr),
          height: Math.round(h * dpr)
        }
      });
    }, 150); // 150ms gives browser time to repaint
  });

  // ESC to cancel
  function onKeyDown(e) {
    if (e.key === "Escape") {
      cleanup();
      document.removeEventListener("keydown", onKeyDown);
      sendResponse({ success: false, cancelled: true });
    }
  }
  document.addEventListener("keydown", onKeyDown);

  function cleanup() {
    root.remove();
    document.removeEventListener("keydown", onKeyDown);
  }
}
