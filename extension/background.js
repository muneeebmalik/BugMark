// ============================================================
// background.js — BugMark
// Runs silently in the background, capturing network requests.
// ============================================================

let networkLogs = [];
let consoleLogs = [];

// Privacy: never capture logs on sensitive sites, and strip credentials /
// tokens from URLs before anything is stored or sent.
const SENSITIVE_SITE = /(bank|pay|wallet|health|medical|login|auth|password)/i;
const SECRET_RE = /(token|password|passwd|secret|api[_-]?key|authorization|cookie|session)([=:\s]+)[^&\s;]+/gi;
const redact = (text) => String(text || "").replace(SECRET_RE, "$1$2[redacted]");

// webRequest is an OPTIONAL permission: only observe when the user granted it
// from the popup. Without it, capture/annotation still work via activeTab.
if (chrome.webRequest?.onCompleted) chrome.webRequest.onCompleted.addListener(
  function (details) {
    if (details.tabId === -1) return; // ignore internal requests
    if (SENSITIVE_SITE.test(details.url)) return; // banking/health/auth pages

    const logEntry = {
      url:        redact(details.url),
      method:     details.method,
      statusCode: details.statusCode,
      timestamp:  new Date().toISOString(),
      tabId:      details.tabId
    };

    networkLogs.push(logEntry);
    if (networkLogs.length > 100) networkLogs.shift(); // keep last 100

    chrome.storage.local.set({ networkLogs });
  },
  { urls: ["http://*/*", "https://*/*"] }
);

// Clear logs when a new page starts loading
chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
  if (changeInfo.status === "loading") {
    networkLogs = [];
    chrome.storage.local.set({ networkLogs: [] });
  }
});

// Handle messages from popup
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === "GET_NETWORK_LOGS") {
    sendResponse({ logs: networkLogs });
  }
  if (message.type === "CONSOLE_LOG") {
    consoleLogs.push({ ...message.entry, message: redact(message.entry?.message || "").slice(0, 1000) });
    if (consoleLogs.length > 50) consoleLogs.shift();
    chrome.storage.local.set({ consoleLogs });
  }
  if (message.type === "GET_CONSOLE_LOGS") {
    sendResponse({ logs: consoleLogs });
  }
  if (message.type === "FLUSH_QUEUE") {
    flushQueue().then((sent) => sendResponse({ sent }));
    return true;
  }
  if (message.type === "CLEAR_LOGS") {
    networkLogs = [];
    chrome.storage.local.set({ networkLogs: [] });
    sendResponse({ success: true });
  }
  return true;
});

// ── Offline queue ─────────────────────────────────────────────
// Reports that could not reach the API are queued in storage and
// retried whenever the extension wakes up.
async function flushQueue() {
  const { reportQueue = [], apiUrl = "", apiToken = "" } =
    await chrome.storage.local.get(["reportQueue", "apiUrl", "apiToken"]);
  if (!apiUrl || !reportQueue.length) return 0;
  const remaining = [];
  let sent = 0;
  const deadLetter = [];
  for (const report of reportQueue) {
    if (report.nextRetryAt && Date.now() < report.nextRetryAt) { remaining.push(report); continue; }
    try {
      const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/bugs`, {
        method: "POST",
        headers: { "Content-Type": "application/json",
                   ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}) },
        body: JSON.stringify(report),
      });
      if (!res.ok) throw new Error(String(res.status));
      sent += 1;
    } catch {
      const attempts = (report.attempts || 0) + 1;
      if (attempts >= 8) deadLetter.push({ ...report, attempts }); // give up, keep for inspection
      else remaining.push({ ...report, attempts,
        nextRetryAt: Date.now() + Math.min(3600_000, 30_000 * 2 ** attempts) + Math.random() * 5000 });
    }
  }
  const { deadLetterQueue = [] } = await chrome.storage.local.get(["deadLetterQueue"]);
  await chrome.storage.local.set({ reportQueue: remaining,
    deadLetterQueue: [...deadLetterQueue, ...deadLetter].slice(-20) });
  return sent;
}
chrome.runtime.onStartup.addListener(flushQueue);
chrome.runtime.onInstalled.addListener(flushQueue);

// ── Capture orchestration ─────────────────────────────────────
// The popup closes as soon as the user clicks the page, so all
// capture flows live here in the background service worker.
const RESTRICTED = /^(chrome|edge|about|chrome-extension|devtools):|^https:\/\/chromewebstore\.google\.com|^https:\/\/chrome\.google\.com\/webstore/;

async function ensureContent(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch { /* already injected or restricted page */ }
}

function sendToTab(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(response);
    });
  });
}

async function cropDataUrl(dataUrl, region) {
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(region.width, region.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, region.x, region.y, region.width, region.height,
    0, 0, region.width, region.height);
  const out = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return blobToDataUrl(out);
}

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

async function compressDataUrl(dataUrl, maxWidth = 1600) {
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return blobToDataUrl(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 }));
}

async function openAnnotate(tab, screenshot, extra = {}) {
  const { sensitiveRects = [] } = extra;
  await chrome.storage.local.set({ pendingBug: {
    screenshot,
    networkLogs: networkLogs.slice(),
    consoleLogs: consoleLogs.slice(),
    pageUrl: redact(tab.url), pageTitle: tab.title,
    timestamp: new Date().toISOString(),
    element: extra.element || null,
    sensitiveRects,
    viewport: extra.viewport || null,
    environment: extra.environment || null,
  }});
  await chrome.tabs.create({ url: chrome.runtime.getURL("annotate.html") });
}

async function captureFlow(mode, tab) {
  if (!tab || RESTRICTED.test(tab.url || "")) {
    await chrome.storage.local.set({ captureError:
      "BugMark cannot capture this page (browser internal or Web Store page). Open a normal website and try again." });
    await chrome.tabs.create({ url: chrome.runtime.getURL("success.html?error=restricted") });
    return;
  }
  await ensureContent(tab.id);
  const sensitive = await sendToTab(tab.id, { type: "SENSITIVE_RECTS" });
  const sensitiveRects = sensitive?.rects || [];

  if (mode === "area" || mode === "picker") {
    const response = await sendToTab(tab.id,
      { type: mode === "area" ? "START_SELECTION" : "START_PICKER" });
    if (!response?.success) return; // user cancelled
    const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    const cropped = await cropDataUrl(shot, response.region);
    await openAnnotate(tab, cropped, { element: response.element, sensitiveRects });
    return;
  }

  if (mode === "fullpage") {
    const info = await sendToTab(tab.id, { type: "PAGE_INFO" });
    if (!info) return;
    const dpr = info.dpr || 1;
    const totalHeight = Math.min(info.height, info.viewportHeight * 8);
    const canvas = new OffscreenCanvas(
      Math.round(info.viewportWidth * dpr), Math.round(totalHeight * dpr));
    const ctx = canvas.getContext("2d");
    for (let y = 0; y < totalHeight; y += info.viewportHeight) {
      await sendToTab(tab.id, { type: "SCROLL_TO", y });
      await new Promise((r) => setTimeout(r, 650)); // capture quota
      const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
      const drawY = Math.round(Math.min(y, totalHeight - info.viewportHeight) * dpr);
      ctx.drawImage(bitmap, 0, drawY);
      if (y + info.viewportHeight >= totalHeight) break;
    }
    await sendToTab(tab.id, { type: "SCROLL_TO", y: 0 });
    const full = await blobToDataUrl(
      await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 }));
    await openAnnotate(tab, await compressDataUrl(full, 1400), { sensitiveRects });
    return;
  }

  // visible tab
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  await openAnnotate(tab, await compressDataUrl(shot), { sensitiveRects });
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === "CAPTURE") {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) =>
      captureFlow(message.mode, tab).catch((err) => console.error("Capture failed", err)));
    sendResponse({ started: true });
  }
  return true;
});
