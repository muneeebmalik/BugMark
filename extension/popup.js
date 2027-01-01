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
chrome.storage.local.get(Object.keys(fields), (stored) => {
  for (const [key, id] of Object.entries(fields)) {
    const input = document.getElementById(id);
    input.value = stored[key] || (key === "apiUrl" ? "http://localhost:8000"
      : key === "dashboardUrl" ? "https://muneeebmalik.github.io/BugMark/" : "");
    input.addEventListener("change", () =>
      chrome.storage.local.set({ [key]: input.value.trim() }));
  }
  checkApi(stored.apiUrl || "http://localhost:8000");
});
async function checkApi(apiUrl) {
  const status = document.getElementById("api-status");
  try {
    const res = await fetch(`${apiUrl.replace(/\/$/, "")}/health`);
    status.textContent = res.ok
      ? "🟢 Dashboard API connected — reports go to the inbox."
      : "🟡 API reachable but unhealthy. Reports will queue offline.";
  } catch {
    status.textContent = "⚪ API offline — reports queue in the browser and send later.";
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
