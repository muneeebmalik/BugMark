// ============================================================
// background.js — BugMark
// Runs silently in the background, capturing network requests.
// ============================================================

let networkLogs = [];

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
  if (message.type === "CLEAR_LOGS") {
    networkLogs = [];
    chrome.storage.local.set({ networkLogs: [] });
    sendResponse({ success: true });
  }
  return true;
});
