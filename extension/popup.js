// ============================================================
// popup.js — BugMark
// Handles the small popup UI.
// When user captures, it:
//   1. Takes the screenshot
//   2. Stores it in chrome.storage.local as "pendingBug"
//   3. Opens annotate.html as a new tab
// ============================================================

const btnFull    = document.getElementById("btn-full");
const btnSelect  = document.getElementById("btn-select");
const recentList = document.getElementById("recent-list");
const loadingOverlay = document.getElementById("loading-overlay");

// ── Show/hide loading overlay ─────────────────────────────────
function showLoading() { loadingOverlay.style.display = "flex"; }
function hideLoading() { loadingOverlay.style.display = "none"; }

// ── Full Tab Capture ──────────────────────────────────────────
btnFull.addEventListener("click", async () => {
  showLoading();

  try {
    // Get active tab info (URL, title, etc.)
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Capture the visible area of the active tab
    chrome.tabs.captureVisibleTab(null, { format: "png" }, async (dataUrl) => {
      if (chrome.runtime.lastError) {
        hideLoading();
        alert("Could not capture screenshot. Try refreshing the page.");
        return;
      }

      // Get network logs from background.js
      const logs = await getNetworkLogs();
      const consoleLogs = await getConsoleLogs();

      // Store everything for annotate.html to pick up
      await storePendingBug({
        screenshot:  dataUrl,
        networkLogs: logs,
        consoleLogs,
        consoleLogs,
        pageUrl:     tab.url,
        pageTitle:   tab.title,
        timestamp:   new Date().toISOString(),
      });

      // Open annotation page as a new tab, then close popup
      chrome.tabs.create({ url: chrome.runtime.getURL("annotate.html") }, () => {
        window.close();
      });
    });

  } catch (err) {
    hideLoading();
    console.error("Capture error:", err);
  }
});

// ── Select Area Capture ───────────────────────────────────────
btnSelect.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  showLoading();

  // Step 1: Ensure content.js is injected into the tab
  // (it may not be ready on some pages, so we inject it explicitly)
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
  } catch (e) {
    // Already injected — that's fine, ignore the error
  }

  // Step 2: Send message to content.js to start the selection overlay.
  // We do NOT close the popup yet — closing it would kill this callback.
  chrome.tabs.sendMessage(tab.id, { type: "START_SELECTION" }, async (response) => {
    hideLoading();

    if (chrome.runtime.lastError) {
      alert("Could not start selection. Please refresh the page and try again.");
      return;
    }

    if (!response || !response.success) {
      // User cancelled with ESC or selected too small an area
      return;
    }

    // Step 3: Now that content.js removed the overlay and waited 150ms,
    // take the screenshot — the page should be clean
    showLoading();
    chrome.tabs.captureVisibleTab(null, { format: "png" }, async (dataUrl) => {
      hideLoading();

      if (chrome.runtime.lastError || !dataUrl) {
        alert("Screenshot failed. Please try again.");
        return;
      }

      // Step 4: Crop to the selected region
      const croppedDataUrl = await cropImage(dataUrl, response.region);

      const logs = await getNetworkLogs();
      const consoleLogs = await getConsoleLogs();

      await storePendingBug({
        screenshot:  croppedDataUrl,
        networkLogs: logs,
        consoleLogs,
        consoleLogs,
        pageUrl:     tab.url,
        pageTitle:   tab.title,
        timestamp:   new Date().toISOString(),
      });

      // Step 5: Open annotation tab and close popup
      chrome.tabs.create({ url: chrome.runtime.getURL("annotate.html") });
      window.close();
    });
  });
});

// ── Crop image to a region ────────────────────────────────────
// Uses OffscreenCanvas (available in service workers & extensions)
function cropImage(dataUrl, region) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = function () {
      const canvas  = document.createElement("canvas");
      canvas.width  = region.width;
      canvas.height = region.height;
      const ctx = canvas.getContext("2d");

      ctx.drawImage(
        img,
        region.x, region.y,         // source position
        region.width, region.height, // source size
        0, 0,                        // dest position
        region.width, region.height  // dest size
      );

      resolve(canvas.toDataURL("image/png"));
    };
    img.src = dataUrl;
  });
}

// ── Get network logs from background ─────────────────────────
function getNetworkLogs() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "GET_NETWORK_LOGS" }, (response) => {
      resolve(response?.logs || []);
    });
  });
}

// ── Store pending bug in chrome.storage ───────────────────────
function storePendingBug(data) {
  data.environment = {
    userAgent: navigator.userAgent,
    language: navigator.language,
    platform: navigator.platform,
    screen: `${screen.width}x${screen.height}`,
    capturedAt: new Date().toISOString(),
  };
  return new Promise((resolve) => {
    chrome.storage.local.set({ pendingBug: data }, resolve);
  });
}

function getConsoleLogs() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "GET_CONSOLE_LOGS" }, (response) => {
      resolve(response?.logs || []);
    });
  });
}

// ── Load recent reports ───────────────────────────────────────
function loadRecentReports() {
  chrome.storage.local.get(["bugReports"], function (result) {
    const reports = result.bugReports || [];

    if (reports.length === 0) {
      recentList.innerHTML = `
        <div class="empty-state">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.3"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          <span>No reports yet</span>
        </div>
      `;
      return;
    }

    const recent = reports.slice(0, 4); // show latest 4
    recentList.innerHTML = recent.map(r => `
      <div class="recent-item">
        <div class="recent-item-title" title="${r.title}">${r.title}</div>
        <span class="badge ${r.priority}">${r.priority}</span>
        <span class="recent-id">${r.id}</span>
      </div>
    `).join("");
  });
}

// Init
loadRecentReports();
chrome.runtime.sendMessage({ type: "FLUSH_QUEUE" });

// ── API settings ──────────────────────────────────────────────
const apiUrlInput = document.getElementById("api-url");
const apiTokenInput = document.getElementById("api-token");
if (apiUrlInput) {
  chrome.storage.local.get(["apiUrl", "apiToken"], (r) => {
    apiUrlInput.value = r.apiUrl || "";
    apiTokenInput.value = r.apiToken || "";
  });
  const saveSettings = () => chrome.storage.local.set({
    apiUrl: apiUrlInput.value.trim(), apiToken: apiTokenInput.value.trim(),
  });
  apiUrlInput.addEventListener("change", saveSettings);
  apiTokenInput.addEventListener("change", saveSettings);
}
