// ============================================================
// background.js — BugMark
// Runs silently in the background, capturing network requests.
// ============================================================

importScripts("privacy.js");

let networkLogs = [];
let consoleLogs = [];

// Empty on purpose: there is no public BugMark backend. The user sets
// their own API URL in the popup; until then reports stay queued.
const DEFAULT_API_URL = "";

// Privacy: never capture logs on sensitive sites, and strip credentials /
// tokens from URLs before anything is stored or sent. The redaction
// rules live in privacy.js so every part of the extension (and the
// backend) cleans reports the same way.
const SENSITIVE_SITE = /(bank|pay|wallet|health|medical|login|auth|password)/i;
const redact = globalThis.BugMarkPrivacy.redact;
const fromExtensionPage = (sender) =>
  sender.id === chrome.runtime.id &&
  String(sender.url || "").startsWith(chrome.runtime.getURL(""));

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

    chrome.storage.local.set({ networkLogs }).catch(() => {});
  },
  { urls: ["http://*/*", "https://*/*"] }
);

// Clear logs when a new page starts loading
chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
  if (changeInfo.status === "loading") {
    networkLogs = [];
    chrome.storage.local.set({ networkLogs: [] }).catch(() => {});
  }
});

// Handle messages from popup / annotate page / content script.
// Log and queue access is for extension pages only; a content script
// may only contribute console entries for its own tab.
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.type === "CONSOLE_LOG") {
    if (!sender.tab || sender.id !== chrome.runtime.id) return true;
    const entry = message.entry || {};
    if (entry.level !== "error" && entry.level !== "warn") return true;
    consoleLogs.push({ level: entry.level,
      message: redact(entry.message || "").slice(0, 1000),
      timestamp: entry.timestamp || new Date().toISOString(),
      pageUrl: redact(entry.pageUrl || sender.tab.url || "") });
    if (consoleLogs.length > 50) consoleLogs.shift();
    chrome.storage.local.set({ consoleLogs }).catch(() => {});
    return true;
  }
  if (!fromExtensionPage(sender)) return true;
  if (message.type === "GET_NETWORK_LOGS") {
    sendResponse({ logs: networkLogs });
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
    consoleLogs = [];
    chrome.storage.local.set({ networkLogs: [], consoleLogs: [] }).catch(() => {});
    sendResponse({ success: true });
  }
  return true;
});

// ── Offline queue ─────────────────────────────────────────────
// Reports that could not reach the API are queued in storage and
// retried whenever the extension wakes up.
async function flushQueue() {
  const stored = await chrome.storage.local.get(["reportQueue", "apiUrl", "apiToken"]);
  const reportQueue = stored.reportQueue || [];
  const apiUrl = stored.apiUrl || DEFAULT_API_URL;
  const apiToken = stored.apiToken || "";
  // No API URL set yet: keep the queue untouched instead of burning
  // retry attempts (and eventually dead-lettering) against nowhere.
  if (!apiUrl || !reportQueue.length) return 0;
  const remaining = [];
  let sent = 0;
  const deadLetter = [];
  for (const report of reportQueue) {
    if (report.nextRetryAt && Date.now() < report.nextRetryAt) { remaining.push(report); continue; }
    const { attempts: _a, nextRetryAt: _n, deliveredToDashboard: _d, ...payload } = report;
    try {
      const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/bugs`, {
        method: "POST",
        headers: { "Content-Type": "application/json",
                   ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}) },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(String(res.status));
      sent += 1;
    } catch {
      const attempts = (report.attempts || 0) + 1;
      if (attempts >= 8) {
        // Keep a light record for inspection, not another full copy of
        // the screenshot/video against the storage quota.
        const { screenshot: _s, videoDataUrl: _v, ...light } = report;
        deadLetter.push({ ...light, attempts, mediaDropped: true });
      } else remaining.push({ ...report, attempts,
        nextRetryAt: Date.now() + Math.min(3600_000, 30_000 * 2 ** attempts) + Math.random() * 5000 });
    }
  }
  try {
    const { deadLetterQueue = [] } = await chrome.storage.local.get(["deadLetterQueue"]);
    await chrome.storage.local.set({ reportQueue: remaining,
      deadLetterQueue: [...deadLetterQueue, ...deadLetter].slice(-20) });
  } catch (err) {
    // Sent reports may be retried and duplicated, but nothing is lost
    // silently: the queue on disk still holds every unsent report.
    console.error("BugMark: could not save the report queue", err);
  }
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
    await chrome.scripting.executeScript({ target: { tabId }, files: ["privacy.js", "content.js"] });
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
  try {
    await chrome.storage.local.set({ pendingBug: {
      screenshot,
      networkLogs: networkLogs.slice(),
      consoleLogs: consoleLogs.slice(),
      pageUrl: redact(tab.url), pageTitle: redact(tab.title || ""),
      timestamp: new Date().toISOString(),
      element: extra.element
        ? { ...extra.element, text: redact(extra.element.text || "") } : null,
      sensitiveRects,
      viewport: extra.viewport || null,
      environment: extra.environment || null,
    }});
  } catch {
    // Storage full (usually old queued reports with video). Say so
    // instead of opening an annotate page with nothing on it.
    await chrome.storage.local.set({ captureError:
      "BugMark could not save the screenshot because extension storage " +
      "is full. Submit or discard older queued reports, then try again."
    }).catch(() => {});
    await chrome.tabs.create({
      url: chrome.runtime.getURL("success.html?error=storage") });
    return;
  }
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
  if (message.type === "CAPTURE" && fromExtensionPage(sender)) {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) =>
      captureFlow(message.mode, tab).catch(async (err) => {
        console.error("Capture failed", err);
        await chrome.storage.local.set({ captureError:
          "Capture failed on this page. Reload the page and try again."
        }).catch(() => {});
        await chrome.tabs.create({
          url: chrome.runtime.getURL("success.html?error=capture") });
      }));
    sendResponse({ started: true });
  }
  return true;
});
