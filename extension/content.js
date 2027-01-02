
// ── Console error capture ─────────────────────────────────────
// Inject privacy.js, then page-hook.js into the page context. The hook
// redacts secrets before anything leaves the page context and posts
// only to this page's own origin, never broadcast with "*".
(function injectConsoleHook() {
  try {
    const parent = document.head || document.documentElement;
    const privacy = document.createElement("script");
    privacy.src = chrome.runtime.getURL("privacy.js");
    privacy.onload = () => {
      privacy.remove();
      const hook = document.createElement("script");
      hook.src = chrome.runtime.getURL("page-hook.js");
      parent.appendChild(hook);
      hook.remove();
    };
    parent.appendChild(privacy);
  } catch (e) { /* page may block injection; network logs still work */ }
})();

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  if (!event.data?.__bugmark) return;
  if (event.data.level !== "error" && event.data.level !== "warn") return;
  const redact = globalThis.BugMarkPrivacy?.redact || ((t) => String(t || ""));
  chrome.runtime.sendMessage({ type: "CONSOLE_LOG", entry: {
    level: event.data.level,
    message: redact(event.data.message).slice(0, 1000),
    timestamp: event.data.timestamp, pageUrl: redact(location.href),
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

// ── Element picker ────────────────────────────────────────────
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === "START_PICKER") { startElementPicker(sendResponse); return true; }
  if (message.type === "PAGE_INFO") {
    sendResponse({ height: document.documentElement.scrollHeight,
      width: document.documentElement.scrollWidth,
      viewportHeight: window.innerHeight, viewportWidth: window.innerWidth,
      dpr: window.devicePixelRatio || 1 });
  }
  if (message.type === "SCROLL_TO") {
    window.scrollTo(0, message.y);
    setTimeout(() => sendResponse({ ok: true }), 350);
    return true;
  }
  if (message.type === "SENSITIVE_RECTS") {
    sendResponse({ rects: findSensitiveRects() });
  }
});

function selectorFor(el) {
  if (el.id) return `#${el.id}`;
  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && parts.length < 4) {
    let part = node.tagName.toLowerCase();
    if (node.className && typeof node.className === "string")
      part += "." + node.className.trim().split(/\s+/).slice(0, 2).join(".");
    parts.unshift(part);
    node = node.parentElement;
  }
  return parts.join(" > ");
}

function startElementPicker(sendResponse) {
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;" +
    "border:2px solid #7c3aed;background:rgba(124,58,237,.12);border-radius:4px;";
  document.body.appendChild(box);
  const label = document.createElement("div");
  label.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;" +
    "background:#141433;color:#fff;font:12px sans-serif;padding:4px 8px;border-radius:6px;";
  document.body.appendChild(label);
  let current = null;
  function onMove(e) {
    current = document.elementFromPoint(e.clientX, e.clientY);
    if (!current || current === box) return;
    const r = current.getBoundingClientRect();
    Object.assign(box.style, { left: r.left + "px", top: r.top + "px",
      width: r.width + "px", height: r.height + "px" });
    label.textContent = selectorFor(current);
    label.style.left = r.left + "px";
    label.style.top = Math.max(0, r.top - 26) + "px";
  }
  function cleanup() {
    box.remove(); label.remove();
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey, true);
  }
  function onClick(e) {
    e.preventDefault(); e.stopPropagation();
    const el = current;
    const r = el.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    cleanup();
    setTimeout(() => sendResponse({ success: true,
      // Never read the field value here. A password field has no innerText,
      // so the old fallback copied the typed password into the report.
      element: { selector: globalThis.BugMarkPrivacy
          ? globalThis.BugMarkPrivacy.redact(selectorFor(el)) : selectorFor(el),
        text: globalThis.BugMarkPrivacy
          ? globalThis.BugMarkPrivacy.safeElementText(el) : "",
        tag: el.tagName.toLowerCase() },
      region: { x: Math.round(Math.max(0, r.left - 8) * dpr),
        y: Math.round(Math.max(0, r.top - 8) * dpr),
        width: Math.round((r.width + 16) * dpr),
        height: Math.round((r.height + 16) * dpr) } }), 150);
  }
  function onKey(e) {
    if (e.key === "Escape") { cleanup(); sendResponse({ success: false, cancelled: true }); }
  }
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
}

// ── Auto-blur: find emails / phones / card numbers on the page ─
function findSensitiveRects() {
  const pattern = /[\w.+-]+@[\w-]+\.[\w.]+|\b(?:\+?\d[\s-]?){10,16}\b/g;
  const rects = [];
  // Password fields show dots, but blur them anyway so a screenshot
  // never even hints at the length of what was typed.
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    const r = input.getBoundingClientRect();
    if (r.width > 0) rects.push({ x: r.left, y: r.top, width: r.width,
      height: r.height, kind: "password" });
  });
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode()) && rects.length < 30) {
    const text = node.nodeValue || "";
    let match;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(text))) {
      const range = document.createRange();
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const r = range.getBoundingClientRect();
      if (r.width > 0) rects.push({ x: r.left, y: r.top, width: r.width, height: r.height,
        kind: match[0].includes("@") ? "email" : "number" });
    }
  }
  return rects;
}
