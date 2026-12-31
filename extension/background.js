// ============================================================
// background.js — BugMark
// Runs silently in the background, capturing network requests.
// ============================================================

let networkLogs = [];
let consoleLogs = [];

// Listen to every completed network request
chrome.webRequest.onCompleted.addListener(
  function (details) {
    if (details.tabId === -1) return; // ignore internal requests

    const logEntry = {
      url:        details.url,
      method:     details.method,
      statusCode: details.statusCode,
      timestamp:  new Date().toISOString(),
      tabId:      details.tabId
    };

    networkLogs.push(logEntry);
    if (networkLogs.length > 100) networkLogs.shift(); // keep last 100

    chrome.storage.local.set({ networkLogs });
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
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
    consoleLogs.push(message.entry);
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
  for (const report of reportQueue) {
    try {
      const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/bugs`, {
        method: "POST",
        headers: { "Content-Type": "application/json",
                   ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}) },
        body: JSON.stringify(report),
      });
      if (!res.ok) throw new Error(String(res.status));
      sent += 1;
    } catch { remaining.push(report); }
  }
  await chrome.storage.local.set({ reportQueue: remaining });
  return sent;
}
chrome.runtime.onStartup.addListener(flushQueue);
chrome.runtime.onInstalled.addListener(flushQueue);
