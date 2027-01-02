const escHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// popup.js — BugMark
// The popup only sends commands; capture flows run in background.js
// because Chrome closes the popup when the user clicks the page.
async function startCapture(mode) {
  // Ask for optional network-log permission only when the user captures;
  // declining still allows screenshot + annotation (least privilege).
  try {
    await chrome.permissions.request({
      permissions: ["webRequest"], origins: ["http://*/*", "https://*/*"] });
  } catch { /* optional */ }
  chrome.runtime.sendMessage({ type: "CAPTURE", mode }, () => window.close());
}
document.getElementById("btn-full").addEventListener("click", () => startCapture("visible"));
document.getElementById("btn-select").addEventListener("click", () => startCapture("area"));
document.getElementById("btn-fullpage").addEventListener("click", () => startCapture("fullpage"));
document.getElementById("btn-picker").addEventListener("click", () => startCapture("picker"));
document.getElementById("btn-record").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("recorder.html") }, () => window.close());
});
const fields = { apiUrl: "api-url", apiToken: "api-token", dashboardUrl: "dashboard-url" };
// The API URL has no default: there is no public BugMark backend, and
// pre-filling localhost sent a fresh install's first report to a server
// that does not exist. Reports queue until the user sets their backend.
const defaults = { dashboardUrl: "https://muneeebmalik.github.io/BugMark/" };
chrome.storage.local.get(Object.keys(fields), (stored) => {
  // Persist the defaults on first run. They used to live only in the
  // input boxes, so a fresh user's first report found no apiUrl in
  // storage, was neither sent nor queued, and still showed success.
  const missing = {};
  for (const [key, value] of Object.entries(defaults))
    if (!stored[key]) missing[key] = value;
  if (Object.keys(missing).length)
    chrome.storage.local.set(missing).catch(() => {});
  for (const [key, id] of Object.entries(fields)) {
    const input = document.getElementById(id);
    input.value = stored[key] || defaults[key] || "";
    input.addEventListener("change", async () => {
      await chrome.storage.local.set({ [key]: input.value.trim() })
        .catch(() => {});
      if (key === "apiUrl") {
        checkApi(input.value.trim());
        // Send anything queued while no API URL was set.
        chrome.runtime.sendMessage({ type: "FLUSH_QUEUE" });
      }
    });
  }
  checkApi(stored.apiUrl || defaults.apiUrl);
});
async function checkApi(apiUrl) {
  const status = document.getElementById("api-status");
  if (!apiUrl) {
    status.textContent = "No API URL set yet. Add your BugMark backend " +
      "address above (local development: http://localhost:8001). " +
      "Reports queue safely in the browser until then.";
    return;
  }
  try {
    const res = await fetch(`${apiUrl.replace(/\/$/, "")}/health`);
    status.textContent = res.ok
      ? "🟢 Dashboard API connected — reports go to the inbox."
      : "🟡 API reachable but unhealthy. Reports will queue offline.";
  } catch {
    status.textContent = "⚪ API unreachable at that address. Reports queue in the browser and send later.";
  }
}
function loadRecentReports() {
  chrome.storage.local.get(["bugReports", "dashboardUrl"], ({ bugReports = [], dashboardUrl }) => {
    const list = document.getElementById("recent-list");
    if (!bugReports.length) {
      list.innerHTML = `<div class="empty-state">No reports yet — capture your first bug above.</div>`;
      return;
    }
    list.innerHTML = bugReports.slice(0, 4).map((r) => `
      <div class="recent-item" data-id="${r.id}" title="Open in dashboard">
        <span class="recent-item-title">${escHtml(r.title)}</span>
        <span class="badge ${escHtml(r.priority)}">${escHtml(r.priority)}</span>
        <span class="recent-id">${escHtml(r.id)}</span>
      </div>`).join("");
    list.querySelectorAll(".recent-item").forEach((item) =>
      item.addEventListener("click", () => {
        const base = (dashboardUrl || "https://muneeebmalik.github.io/BugMark/").replace(/\/?$/, "/");
        chrome.tabs.create({ url: `${base}#bugs` }, () => window.close());
      }));
  });
}
loadRecentReports();
chrome.runtime.sendMessage({ type: "FLUSH_QUEUE" });
