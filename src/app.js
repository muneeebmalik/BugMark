"use strict";
(function () {
  const $ = (id) => document.getElementById(id);
  const BM = window.BugMark;
  const DAY = 864e5;
  const iso = (daysAgo) => new Date(Date.now() - daysAgo * DAY).toISOString();

  const shot = (label, color) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="${color}"/><rect x="60" y="60" width="680" height="330" rx="18" fill="rgba(255,255,255,.92)"/><text x="400" y="215" font-family="sans-serif" font-size="34" font-weight="bold" text-anchor="middle" fill="#16233a">${label}</text><text x="400" y="260" font-family="sans-serif" font-size="19" text-anchor="middle" fill="#5a6b84">Annotated screenshot from BugMark extension</text><circle cx="640" cy="130" r="42" fill="none" stroke="#dc2626" stroke-width="7"/></svg>`);
  const env = { userAgent: "Chrome 131 · Windows 11", language: "en-PK", platform: "Win32", screen: "1920x1080" };

  const SAMPLES = [
    { id: "BUG-101", title: "Login page crashes on submit", description: "Clicking login throws a white screen for some users.",
      steps: "1. Open /login 2. Enter valid credentials 3. Click Login", project: "Web App",
      assignee: "Ali Raza", severity: "Critical", priority: "P0", status: "In Progress",
      tags: ["login", "crash"], createdAt: iso(2.2), pageUrl: "https://shop.example.pk/login",
      screenshot: shot("Login white screen", "#7c2d12"), environment: env,
      networkLogs: [
        { method: "POST", url: "https://api.example.pk/auth/login", statusCode: 500 },
        { method: "GET", url: "https://api.example.pk/me", statusCode: 401 },
      ],
      consoleLogs: [{ level: "error", message: "TypeError: Cannot read properties of undefined (reading 'token')" }],
      comments: [{ author: "Ali Raza", text: "Reproduced on Chrome. Null token in auth response.", at: iso(2) }] },
    { id: "BUG-102", title: "Payment gateway timeout on checkout", description: "Orders above Rs 50,000 time out after 30 seconds.",
      project: "Web App", assignee: "Sara Khan", severity: "Critical", priority: "P0", status: "Open",
      tags: ["payments"], createdAt: iso(0.6), pageUrl: "https://shop.example.pk/checkout",
      screenshot: shot("Checkout timeout", "#0e3a5f"), environment: env,
      networkLogs: [
        { method: "POST", url: "https://api.example.pk/payments/charge", statusCode: 504 },
        { method: "GET", url: "https://api.example.pk/cart", statusCode: 200 },
      ],
      consoleLogs: [{ level: "warn", message: "Payment request exceeded 30000ms" }] },
    { id: "BUG-103", title: "Dashboard charts overlap on mobile", description: "Bar chart labels collide below 400px width.",
      project: "Web App", assignee: "Muneeb Asif", severity: "Medium", priority: "P2", status: "Open",
      tags: ["ui", "mobile"], createdAt: iso(3) },
    { id: "BUG-104", title: "API returns 500 for empty search query", description: "GET /search?q= crashes the handler.",
      project: "API", assignee: "Ali Raza", severity: "High", priority: "P1", status: "In Review",
      tags: ["api", "search"], createdAt: iso(1.5) },
    { id: "BUG-105", title: "Password reset email arrives late", description: "Reset emails delayed 10-15 minutes.",
      project: "API", assignee: "Sara Khan", severity: "High", priority: "P1", status: "Open",
      tags: ["email", "auth"], createdAt: iso(4.5) },
    { id: "BUG-106", title: "Typo in footer copyright year", description: "Shows 2025 instead of 2027.",
      project: "Website", assignee: "Unassigned", severity: "Low", priority: "P3", status: "Open",
      tags: ["content"], createdAt: iso(6) },
    { id: "BUG-107", title: "Session expires during file upload", description: "Large uploads fail when token refresh races.",
      project: "Web App", assignee: "Muneeb Asif", severity: "High", priority: "P1", status: "Resolved",
      tags: ["upload", "auth"], createdAt: iso(9), resolvedAt: iso(7) },
    { id: "BUG-108", title: "Search results show deleted items", description: "Soft-deleted records still indexed.",
      project: "API", assignee: "Ali Raza", severity: "Medium", priority: "P2", status: "Closed",
      tags: ["search"], createdAt: iso(12), resolvedAt: iso(10) },
    { id: "BUG-109", title: "Profile picture upload fails on Android Chrome",
      description: "Reported from the extension, waiting for triage.", project: "Web App",
      assignee: "Unassigned", severity: "Medium", priority: "P2", status: "Inbox",
      tags: ["upload", "mobile"], createdAt: iso(0.2), pageUrl: "https://shop.example.pk/profile",
      screenshot: shot("Upload failed", "#14532d"), environment: { ...env, userAgent: "Chrome 131 · Android 14", screen: "412x915" },
      networkLogs: [{ method: "POST", url: "https://api.example.pk/upload/avatar", statusCode: 413 }],
      consoleLogs: [] },
  ];
  const EXTRA_TITLES = ["Cart total not updating","OTP not received on Jazz network","Image gallery swipe lag","Dark mode text invisible","Export CSV missing columns","Notification badge stuck at 3","Map pins wrong location","Video player buffering loop","Coupon code rejected wrongly","Address form validation error","Push notification opens wrong screen","Table sorting broken on Safari","File download corrupted","Chat messages duplicate","Calendar sync missing events","Price rounding mismatch","Login with Google fails","Search filters reset on back","Avatar crop tool stretched","Invoice PDF blank page","Stock count goes negative"];
  const PROJECTS = ["Mobile App","Web Platform","API & Backend","Design System","E-commerce"];
  EXTRA_TITLES.forEach((title,i)=>SAMPLES.push({id:"BUG-"+(110+i),title,description:"Reported by QA during regression testing.",project:PROJECTS[i%5],severity:["Critical","High","Medium","Low"][i%4],status:["Inbox","Open","In Progress","In Review","Resolved","Closed"][i%6],assignee:["Ali Raza","Fatima Noor","Sara Khan","Hassan Tariq"][i%4],reporter:"Fatima Noor",dueDate:new Date(Date.now()+(i-5)*86400000).toISOString().slice(0,10)}));
  SAMPLES.forEach((b,i)=>{SAMPLES[i]=BM.createBug(b)});

  // Versioned store (v2): {version, savedAt, bugs}. Migrates the legacy
  // unversioned "bugmark-bugs" array on first load; unknown future versions
  // fall back to samples instead of breaking silently.
  const STORE_KEY = "bugmark-store";
  const STORE_VERSION = 2;
  function loadBugs() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (raw && raw.version === STORE_VERSION && Array.isArray(raw.bugs)) return raw.bugs;
      const legacy = JSON.parse(localStorage.getItem("bugmark-bugs") || "null");
      if (Array.isArray(legacy)) return legacy; // migrated on first save()
    } catch { /* corrupted storage -> samples */ }
    return SAMPLES;
  }
  let bugs = loadBugs().map((b) => BM.createBug(b));
  let selectedId = null;
  let toastTimer = null;

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function save() {
    const payload = JSON.stringify({ version: STORE_VERSION, savedAt: new Date().toISOString(), bugs });
    try {
      localStorage.setItem(STORE_KEY, payload);
      localStorage.removeItem("bugmark-bugs"); // legacy key, migrated
      return true;
    } catch {
      // Quota (screenshots/video data URLs): retry without heavy media so
      // the bug records themselves are never silently lost.
      try {
        const light = bugs.map((b) => ({ ...b, screenshot: null, videoDataUrl: null }));
        localStorage.setItem(STORE_KEY, JSON.stringify(
          { version: STORE_VERSION, savedAt: new Date().toISOString(), bugs: light }));
        toast("Storage full — saved without screenshots. Export CSV to back up.");
        return true;
      } catch {
        toast("Storage full — changes could not be saved. Export CSV to back up.");
        return false;
      }
    }
  }
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } };
  const lsSet = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { toast("Storage full — could not save."); return false; }
  };
  let selectedWorkspace = null;
  let heatMode = "created";
  const dueOf = (b) => b.dueDate ? new Date(b.dueDate + "T12:00:00")
    : new Date(new Date(b.createdAt).getTime() + (BM.SLA_HOURS[b.severity] || 168) * 36e5);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Only allow image data URLs / https for <img src> (guest + extension input
  // is untrusted; a crafted value must not break out of the attribute).
  const safeImgSrc = (v) => (typeof v === "string" &&
    (v.startsWith("data:image/") || v.startsWith("https://"))) ? esc(v) : "";
  const sevClass = (v) => BM.SEVERITIES.includes(v) ? v : "Medium";

  function drawVertical(el, items) {
    if (!el) return;
    const max = Math.max(...items.map((i) => i.value), 1);
    const colors = ["#7c3aed", "#2563eb", "#0e9f8a", "#e0a83c", "#e05252", "#db2777"];
    el.innerHTML = `<div class="vchart">${items.map((item,i)=>`<div class="vcol"><strong>${item.value}</strong><span class="vbar" style="height:${Math.max(6,item.value/max*160)}px;background:${item.color||colors[i%colors.length]}"></span><small>${esc(item.label)}</small></div>`).join("")}</div>`;
  }
  function drawBars(el, items) {
    if (!el) return;
    if (!items.length) { el.innerHTML = '<p class="empty">No data yet</p>'; return; }
    const max = Math.max(...items.map((i) => i.value), 1);
    const colors = ["#7c3aed", "#2563eb", "#0e9f8a", "#e0a83c", "#e05252", "#db2777"];
    el.innerHTML = items.map((item, i) => `
      <div class="bar-row">
        <span class="bar-label">${esc(item.label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${Math.max(4, item.value / max * 100)}%;background:${item.color || colors[i % colors.length]}"></span></span>
        <strong class="bar-value">${item.value}</strong>
      </div>`).join("");
  }

  const PAGES = ["dashboard", "bugs", "report", "board", "analytics", "guest", "projects", "members", "sprint", "activity", "sla", "integrations", "insights", "calendar", "reports"];
  function showPage(page, pushHash = true) {
    if (!PAGES.includes(page)) page = "dashboard";
    document.querySelectorAll(".page").forEach((el) =>
      el.classList.toggle("active", el.dataset.page === page));
    document.querySelectorAll("[data-nav]").forEach((el) =>
      el.classList.toggle("active", el.dataset.nav === page));
    if (pushHash && location.hash !== `#${page}`) history.replaceState(null, "", `#${page}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
    renderAll();
  }
  document.querySelectorAll("[data-nav]").forEach((el) =>
    el.addEventListener("click", (e) => { e.preventDefault(); showPage(el.dataset.nav); }));
  window.addEventListener("hashchange", () => showPage(location.hash.slice(1), false));

  function badge(bug) {
    return `<span class="badge ${sevClass(bug.severity)}">${esc(bug.severity)}</span>`;
  }

  function renderDashboard() {
    const s = BM.stats(bugs);
    $("statTotal").textContent = s.total;
    $("statOpen").textContent = s.open;
    $("statCritical").textContent = s.criticalOpen;
    $("statOverdue").textContent = s.overdue;
    const urgent = BM.filterBugs(bugs.filter(BM.isOpen), {}).slice(0, 5);
    $("urgentList").innerHTML = urgent.length ? urgent.map((bug) => `
      <div class="urgent-item" data-open="${esc(bug.id)}">
        ${badge(bug)}
        <span><strong>${esc(bug.title)}</strong><br><small>${esc(bug.id)} · ${esc(bug.project)} · ${esc(bug.assignee)}${BM.isOverdue(bug) ? ' · <b style="color:#b3261e">SLA overdue</b>' : ""}</small></span>
        <span class="score-pill ${BM.urgencyScore(bug) >= 75 ? "weak" : ""}">${BM.urgencyScore(bug)}</span>
      </div>`).join("") : `<p class="empty">No open bugs. 🎉</p>`;
    drawBars($("assigneeChart"),
      Object.entries(s.byAssignee).map(([label, value]) => ({ label, value })));
    document.querySelectorAll("[data-open]").forEach((el) =>
      el.addEventListener("click", () => { selectedId = el.dataset.open; showPage("bugs"); }));
  }

  function renderBugs() {
    const projects = [...new Set(bugs.map((b) => b.project))];
    const current = $("filterProject").value;
    $("filterProject").innerHTML = `<option value="">All projects</option>` +
      projects.map((p) => `<option ${p === current ? "selected" : ""}>${esc(p)}</option>`).join("");
    const visible = BM.filterBugs(bugs, {
      query: $("bugSearch").value,
      status: $("filterStatus").value,
      severity: $("filterSeverity").value,
      project: $("filterProject").value,
      sort: $("bugSort").value,
    });
    $("bugBody").innerHTML = visible.length ? visible.map((bug) => `
      <tr data-bug="${esc(bug.id)}">
        <td><strong>${esc(bug.id)}</strong></td>
        <td>${esc(bug.title)}<br><small class="empty">${esc(bug.project)} · ${esc(bug.priority)}${BM.isOverdue(bug) ? ' · <span class="badge overdue">OVERDUE</span>' : ""}</small></td>
        <td>${badge(bug)}</td>
        <td><span class="badge status">${esc(bug.status)}</span></td>
        <td>${esc(bug.assignee)}</td>
        <td><span class="score-pill ${BM.urgencyScore(bug) >= 75 ? "weak" : BM.urgencyScore(bug) === 0 ? "strong" : ""}">${BM.urgencyScore(bug)}</span></td>
      </tr>`).join("")
      : `<tr><td colspan="6" class="empty">No bugs match.</td></tr>`;
    document.querySelectorAll("[data-bug]").forEach((row) =>
      row.addEventListener("click", () => { selectedId = row.dataset.bug; renderDetail(); }));
    renderDetail();
  }

  function renderDetail() {
    const bug = bugs.find((b) => b.id === selectedId);
    if (!bug) { $("bugDetail").innerHTML = ""; return; }
    const dupes = BM.findDuplicates(bug, bugs);
    $("bugDetail").innerHTML = `
      <div class="detail-card">
        <h3>${esc(bug.id)}: ${esc(bug.title)}</h3>
        <div class="detail-meta">
          ${badge(bug)}<span class="badge status">${esc(bug.status)}</span>
          <span class="chip">${esc(bug.priority)}</span><span class="chip">${esc(bug.project)}</span>
          <span class="chip">👤 ${esc(bug.assignee)}</span>
          <span class="chip">Urgency ${BM.urgencyScore(bug)}</span>
          ${BM.isOverdue(bug) ? '<span class="badge overdue">SLA OVERDUE</span>' : ""}
        </div>
        <p>${esc(bug.description) || "<span class='empty'>No description.</span>"}</p>
        ${bug.screenshot ? `<img class="bug-shot" src="${safeImgSrc(bug.screenshot)}" alt="Annotated screenshot" />` : ""}
        ${bug.pageUrl ? `<p class="note">🌐 ${esc(bug.pageUrl)}${bug.environment ? ` · ${esc(bug.environment.userAgent || "")} · ${esc(bug.environment.screen || "")}` : ""}</p>` : ""}
        ${(() => { const hints = BM.rootCauseHints(bug); const sev = BM.suggestSeverity(bug);
          const who = BM.suggestAssignee(bug, bugs);
          return `<div class="smart-panel"><strong>🤖 Smart triage</strong>
            <p>Suggested severity: <b>${esc(sev)}</b>${sev !== bug.severity ? ` (currently ${esc(bug.severity)})` : ""}
            ${who ? ` · Suggested assignee: <b>${esc(who)}</b>` : ""}</p>
            ${hints.map((h) => `<p>💡 ${esc(h)}</p>`).join("")}</div>`; })()}
        ${(bug.networkLogs || []).length ? `<h3>Network logs</h3><div class="table-wrap"><table>
          <thead><tr><th>Method</th><th>URL</th><th>Status</th></tr></thead><tbody>
          ${bug.networkLogs.map((l) => `<tr><td>${esc(l.method)}</td><td>${esc(l.url)}</td>
            <td><span class="badge ${l.statusCode >= 500 ? "Critical" : l.statusCode >= 400 ? "High" : "Low"}">${esc(l.statusCode)}</span></td></tr>`).join("")}
          </tbody></table></div>` : ""}
        ${(bug.consoleLogs || []).length ? `<h3>Console</h3>
          ${bug.consoleLogs.map((c) => `<div class="comment"><strong>${esc(c.level)}</strong><br><code>${esc(c.message)}</code></div>`).join("")}` : ""}
        ${bug.steps ? `<p><strong>Steps:</strong><br>${esc(bug.steps).replace(/\n/g, "<br>")}</p>` : ""}
        <p class="note">Reported by ${esc(bug.reporter)} · ${new Date(bug.createdAt).toLocaleString()}
          ${bug.tags.length ? "· " + bug.tags.map((t) => `#${esc(t)}`).join(" ") : ""}</p>
        ${dupes.length ? `<div class="dupe-warn">🔁 Possible duplicates: ${dupes.map((d) => `${esc(d.bug.id)} (${d.score}% similar)`).join(", ")}</div>` : ""}
        <h3>Change status</h3>
        <div class="actions" style="margin-top:6px">
          ${BM.STATUSES.map((s) => `<button type="button" class="ghost" data-status="${esc(s)}" ${s === bug.status ? "disabled" : ""}>${esc(s)}</button>`).join("")}
          ${["Project Lead","Admin"].includes(window.BugMarkUser?.role) ? '<button type="button" class="ghost danger" id="deleteBugBtn">🗑️ Delete</button>' : ""}
        </div>
        <h3>Comments (${bug.comments.length})</h3>
        ${bug.comments.map((c) => `<div class="comment"><strong>${esc(c.author)}</strong> <small>${new Date(c.at).toLocaleString()}</small><br>${esc(c.text)}</div>`).join("") || '<p class="empty">No comments yet.</p>'}
        <label><span>Add a comment</span><textarea id="commentText" rows="2" placeholder="Update, findings, fix notes…"></textarea></label>
        <div class="actions"><button type="button" id="addCommentBtn">💬 Comment</button></div>
      </div>`;
    document.querySelectorAll("[data-status]").forEach((btn) =>
      btn.addEventListener("click", () => {
        bugs = bugs.map((b) => (b.id === bug.id ? BM.transition(b, btn.dataset.status) : b));
        save(); renderAll();
        toast(`${esc(bug.id)} → ${btn.dataset.status}`);
      }));
    $("deleteBugBtn")?.addEventListener("click", () => {
      bugs = bugs.filter((b) => b.id !== bug.id);
      selectedId = null; save(); renderAll();
      toast(`${esc(bug.id)} deleted`);
    });
    $("addCommentBtn").addEventListener("click", () => {
      const text = $("commentText").value.trim();
      if (!text) return;
      bug.comments.push({ author: "Muneeb Asif", text, at: new Date().toISOString() });
      bug.updatedAt = new Date().toISOString();
      save(); renderAll();
      toast("Comment added");
    });
  }

  function renderBoard() {
    $("boardEl").innerHTML = BM.STATUSES.map((status) => {
      const col = bugs.filter((b) => b.status === status);
      const idx = BM.STATUSES.indexOf(status);
      return `<div class="board-col"><h4>${esc(status)}<span>${col.length}</span></h4>
        ${col.map((bug) => `<div class="bug-card">
          <small>${esc(bug.id)} · ${esc(bug.project)}</small>
          <strong>${esc(bug.title)}</strong>
          <small>${badge(bug)} ${esc(bug.priority)} · ${esc(bug.assignee)}</small>
          <div class="move">
            <button type="button" data-move="${esc(bug.id)}|-1" ${idx === 0 ? "disabled" : ""}>←</button>
            <button type="button" data-move="${esc(bug.id)}|1" ${idx === BM.STATUSES.length - 1 ? "disabled" : ""}>→</button>
          </div></div>`).join("") || '<p class="empty">Empty</p>'}
      </div>`;
    }).join("");
    document.querySelectorAll("[data-move]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const [id, delta] = btn.dataset.move.split("|");
        const bug = bugs.find((b) => b.id === id);
        const next = BM.STATUSES[BM.STATUSES.indexOf(bug.status) + Number(delta)];
        bugs = bugs.map((b) => (b.id === id ? BM.transition(b, next) : b));
        save(); renderAll();
        toast(`${id} → ${next}`);
      }));
  }

  function renderAnalytics() {
    const s = BM.stats(bugs);
    $("statRate").textContent = `${s.resolutionRate}%`;
    $("statAvgFix").textContent = s.avgResolutionHours === null ? "—" : `${s.avgResolutionHours}h`;
    $("statResolved").textContent = s.resolved;
    $("statProjects").textContent = Object.keys(s.byProject).length;
    drawVertical($("statusChart"), Object.entries(s.byStatus).map(([label, value]) => ({ label, value })));
    const totalB = Math.max(bugs.length,1);
    const donut = $("donutChart");
    if (donut) {
      const statusColors = { Inbox: "#f87171", Open: "#7c3aed", "In Progress": "#a78bfa", "In Review": "#e0a83c", Resolved: "#22c55e", Closed: "#94a3b8" };
      let acc = 0;
      const stops = Object.entries(s.byStatus).filter(([, v]) => v > 0).map(([k, v]) => {
        const from = acc; acc += v / totalB * 100;
        return `${statusColors[k] || "#c4b5fd"} ${from}% ${acc}%`;
      });
      donut.style.background = stops.length ? `conic-gradient(${stops.join(", ")})` : "#e9d5ff";
      donut.innerHTML = `<span><strong>${bugs.length}</strong><small>Total Bugs</small></span>`;
    }
    const legend = $("statusLegend"); if (legend) legend.innerHTML = Object.entries(s.byStatus).map(([k,v])=>`<p class="legend-row"><i class="legend-dot"></i>${esc(k)}<b>${v}</b><span>${Math.round(v/totalB*100)}%</span></p>`).join("");
    const sevColors = { Critical: "#b3261e", High: "#e65100", Medium: "#e0a83c", Low: "#0e9f8a" };
    drawVertical($("severityChart2"), Object.entries(s.byProject).map(([label,value])=>({label,value})));
    drawVertical($("severityChart"), Object.entries(s.bySeverity)
      .map(([label, value]) => ({ label, value, color: sevColors[label] })));
    drawVertical($("projectChart"), Object.entries(s.byProject).map(([label, value]) => ({ label, value })));
  }

  function renderWeekly() {
    const el = $("weeklyReport");
    if (!el) return;
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const recent = bugs.filter((b) => new Date(b.createdAt).getTime() >= weekAgo);
    const resolved = bugs.filter((b) => ["Resolved", "Closed"].includes(b.status));
    const critical = bugs.filter((b) => b.severity === "Critical" && !["Resolved", "Closed"].includes(b.status));
    const overdue = bugs.filter((b) => BM.isOverdue?.(b));
    const lines = [
      `BugMark weekly report — ${new Date().toLocaleDateString()}`,
      `New bugs (7 days): ${recent.length}`,
      `Open now: ${bugs.filter((b) => !["Resolved", "Closed"].includes(b.status)).length}`,
      `Resolved/closed total: ${resolved.length}`,
      `Critical still open: ${critical.length}${critical.length ? " (" + critical.map((b) => b.id).join(", ") + ")" : ""}`,
      `SLA overdue: ${overdue.length}`,
      "",
      "Most urgent:",
      ...bugs.filter((b) => !["Resolved", "Closed"].includes(b.status)).sort((x, y) => BM.urgencyScore(y) - BM.urgencyScore(x))
        .slice(0, 3).map((b) => `- ${esc(b.id)} ${esc(b.title)} [${esc(b.severity)}, ${esc(b.status)}, ${esc(b.assignee || "Unassigned")}]`),
    ];
    el.textContent = lines.join("\n");
  }
  $("copyWeeklyBtn")?.addEventListener("click", async () => {
    await navigator.clipboard.writeText($("weeklyReport").textContent).catch(() => {});
    toast("Weekly report copied");
  });
  $("downloadWeeklyBtn")?.addEventListener("click", () => {
    const blob = new Blob([$("weeklyReport").textContent], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "bugmark-weekly-report.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  const WORKSPACES = {
    all: null,
    product: ["Web App", "API"],
    client: ["Website", "Guest reports"],
  };
  const MEMBERS = [
    { name: "Muneeb Asif", role: "Project Lead", email: "lead@bugmark.app" },
    { name: "Ali Raza", role: "Developer", email: "dev@bugmark.app" },
    { name: "Fatima Noor", role: "Tester", email: "tester@bugmark.app" },
    { name: "Hassan Tariq", role: "Developer", email: "hassan@bugmark.app" },
    { name: "Ayesha Khan", role: "Tester", email: "ayesha@bugmark.app" },
  ];
  function avatarFor(name) {
    const colors = ["#7c3aed", "#2563eb", "#0e9f8a", "#db2777", "#e0a83c", "#0891b2"];
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % colors.length;
    const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    return `<span class="avatar mini" style="background:${colors[hash]}">${esc(initials)}</span>`;
  }
  function visibleBugs() {
    const ws = $("workspaceSelect")?.value || "all";
    const allowed = WORKSPACES[ws];
    return allowed ? bugs.filter((b) => allowed.includes(b.project)) : bugs;
  }
  function renderProjects() {
    const list = visibleBugs();
    const deleted = lsGet("bugmark-deleted-projects", []);
    const projects = [...new Set(list.map((b) => b.project || "General"))].filter((p) => !deleted.includes(p));
    const saved = lsGet("bugmark-projects", []).filter((p) => !deleted.includes(p.name));
    const card = (project, items, extra = "") => {
      const open = items.filter(BM.isOpen);
      const critical = open.filter((b) => b.severity === "Critical").length;
      const done = items.length - open.length;
      const pct = items.length ? Math.round(done / items.length * 100) : 0;
      const members = [...new Set(items.map((b) => b.assignee).filter(Boolean))];
      const status = !items.length ? "active" : pct === 100 ? "completed"
        : open.some((b) => ["In Progress", "In Review"].includes(b.status)) ? "active" : "onhold";
      return `<article class="project-card" data-project="${esc(project)}" data-status="${status}">
        <h3>📁 ${esc(project)}</h3>${extra}
        <p>${items.length} bugs · ${open.length} open · ${critical} critical</p>
        <div class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></div>
        <small>${pct}% resolved</small>
        <div class="avatar-stack">${members.map(avatarFor).join("")}</div>
        <button type="button" class="btn ghost" data-delete-project="${esc(project)}">Delete project</button>
      </article>`;
    };
    $("projectGrid").innerHTML =
      saved.map((p) => card(p.name, list.filter((b) => b.project === p.name),
        `<p class="note">Workspace: ${esc(p.workspace || "—")} · Assigned to: ${esc((p.assignees || []).join(", ") || "—")}</p>`)).join("") +
      projects.filter((p) => !saved.some((s) => s.name === p))
        .map((project) => card(project, list.filter((b) => (b.project || "General") === project))).join("")
      || '<p class="empty">No projects in this workspace yet.</p>';
    $("projectGrid").querySelectorAll("[data-delete-project]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const name = btn.dataset.deleteProject;
        if (!confirm(`Delete project "${esc(name)}"? It will stay deleted after refresh.`)) return;
        lsSet("bugmark-deleted-projects", [...new Set([...lsGet("bugmark-deleted-projects", []), name])]);
        lsSet("bugmark-projects", lsGet("bugmark-projects", []).filter((p) => p.name !== name));
        renderProjects(); toast("Project deleted: " + name);
      }));
    $("projectGrid").querySelectorAll("[data-project]").forEach((cardEl) =>
      cardEl.addEventListener("click", () => openProjectDetail(cardEl.dataset.project)));
    applyProjectTab();
  }
  function openProjectDetail(project) {
    const items = bugs.filter((b) => (b.project || "General") === project);
    const open = items.filter(BM.isOpen);
    const pct = items.length ? Math.round((items.length - open.length) / items.length * 100) : 0;
    const byPerson = {};
    items.forEach((b) => { byPerson[b.assignee || "Unassigned"] = (byPerson[b.assignee || "Unassigned"] || 0) + 1; });
    $("workspaceTitle").textContent = "📁 " + project;
    $("workspaceProjects").innerHTML = `<article class="project-card">
      <h3>${esc(project)}</h3>
      <p class="note">${items.length} bugs · ${open.length} open · ${pct}% finished</p>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <p><strong>Team members</strong></p>
      <p class="note">${Object.entries(byPerson).map(([n, c]) => `${esc(n)} — ${c} bugs`).join("<br>") || "No team yet"}</p>
      <p><strong>Recent bugs</strong></p>
      <p class="note">${items.slice(0, 6).map((b) => `${esc(b.id)} ${esc(b.title)} · ${esc(b.severity)} · ${esc(b.status)}`).join("<br>") || "No bugs reported yet"}</p>
      <button type="button" class="btn" id="detailViewBugs">View bugs</button>
      <button type="button" class="btn ghost" onclick="document.getElementById('workspaceModal').classList.add('hidden')">Close</button>
    </article>`;
    $("workspaceModal").classList.remove("hidden");
    $("detailViewBugs")?.addEventListener("click", () => {
      $("workspaceModal").classList.add("hidden");
      const search = $("bugSearch"); if (search) search.value = project;
      showPage("bugs"); renderBugs();
    });
  }
  function applyProjectTab() {
    const label = document.querySelector("#projectTabs button.active")?.textContent.trim() || "All Projects";
    const want = { "Active": "active", "On Hold": "onhold", "Completed": "completed", "Archived": "archived" }[label];
    document.querySelectorAll("#projectGrid [data-project]").forEach((c) =>
      c.style.display = (!want || c.dataset.status === want) ? "" : "none");
  }
  function renderMembers() {
    $("memberList").innerHTML = MEMBERS.map((member) => {
      const assigned = bugs.filter((b) => b.assignee === member.name && BM.isOpen(b));
      return `<div class="member-row">${avatarFor(member.name)}
        <span><strong>${esc(member.name)}</strong><small>${esc(member.email)}</small></span>
        <span class="role-badge">${esc(member.role)}</span>
        <b>${assigned.length} open</b></div>`;
    }).join("");
  }

  function pointsFor(bug) {
    return { Critical: 8, High: 5, Medium: 3, Low: 1 }[bug.severity] || 3;
  }
  function renderSprint() {
    const open = bugs.filter(BM.isOpen);
    const totalPoints = bugs.reduce((sum, b) => sum + pointsFor(b), 0);
    const donePoints = bugs.filter((b) => !BM.isOpen(b)).reduce((sum, b) => sum + pointsFor(b), 0);
    $("sprintStats").innerHTML = `
      <div class="stat"><b>Sprint 14</b><span>6 days left</span></div>
      <div class="stat"><b>${donePoints}/${totalPoints}</b><span>Story points done</span></div>
      <div class="stat"><b>${open.length}</b><span>Bugs remaining</span></div>
      <div class="stat"><b>${totalPoints ? Math.round(donePoints / totalPoints * 100) : 0}%</b><span>Sprint progress</span></div>`;
    const days = 10;
    $("burndown").innerHTML = Array.from({ length: days }, (_, i) => {
      const ideal = Math.round(bugs.length * (1 - i / (days - 1)));
      const actual = Math.max(open.length, bugs.length - Math.round((bugs.length - open.length) * i / (days - 1)));
      const h = Math.max(6, actual / Math.max(1, bugs.length) * 120);
      return `<div class="burn-col" title="Day ${i + 1}: ${actual} remaining (ideal ${ideal})">
        <span class="burn-bar" style="height:${h}px"></span><small>${i + 1}</small></div>`;
    }).join("");
    const devs = MEMBERS.filter((m) => m.role === "Developer" || m.role === "Project Lead");
    $("capacityList").innerHTML = devs.map((m) => {
      const load = open.filter((b) => b.assignee === m.name).reduce((sum, b) => sum + pointsFor(b), 0);
      const pct = Math.min(100, load / 20 * 100);
      return `<div class="bar-row"><span class="bar-label">${avatarFor(m.name)} ${esc(m.name)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${pct}%;background:${pct > 80 ? "#b3261e" : "#7c3aed"}"></span></span>
        <strong class="bar-value">${load} pts</strong></div>`;
    }).join("");
    const vel = $("velocityValue"); if (vel) vel.textContent = donePoints;
    const velNote = $("velocityNote");
    if (velNote) velNote.textContent = `story points done of ${totalPoints} total`;
    $("sprintBacklog").innerHTML = open
      .sort((x, y) => BM.urgencyScore(y) - BM.urgencyScore(x)).slice(0, 6)
      .map((b) => `<div class="member-row"><span class="drag-handle">⠿</span><span class="badge ${esc(b.severity)}">${esc(b.severity)}</span>
        <span><strong>${esc(b.title)}</strong><small>${esc(b.id)} · ${esc(b.project)} · ${esc(b.status)}</small></span>
        ${b.assignee ? avatarFor(b.assignee) : ""}<b>${pointsFor(b)} pts</b></div>`).join("");
  }
  function renderActivity() {
    const rel = (isoDate) => {
      const h = Math.max(0, Math.round((Date.now() - new Date(isoDate)) / 36e5));
      return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
    };
    const events = [...bugs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 8).map((b) => ({
        who: b.reporter || "Guest", what: "reported", bug: b, when: rel(b.createdAt),
      }));
    $("activityFeed").innerHTML = events.map((e) => `
      <div class="timeline-item">${avatarFor(e.who)}
        <span><strong>${esc(e.who)}</strong> ${esc(e.what)} <b>${esc(e.bug.id)}</b> ${esc(e.bug.title)}
        <small>${e.when} · ${esc(e.bug.project)}</small></span></div>`).join("");
  }
  function renderSla() {
    const open = bugs.filter(BM.isOpen);
    const overdue = open.filter((b) => BM.isOverdue(b));
    $("slaStats").innerHTML = `
      <div class="stat"><b>${overdue.length}</b><span>Breached</span></div>
      <div class="stat"><b>${open.length - overdue.length}</b><span>Within SLA</span></div>
      <div class="stat"><b>${open.length ? Math.round((open.length - overdue.length) / open.length * 100) : 100}%</b><span>SLA compliance</span></div>
      <div class="stat"><b>Ali Raza</b><span>On-call</span></div>`;
    $("slaList").innerHTML = open
      .sort((x, y) => BM.urgencyScore(y) - BM.urgencyScore(x)).slice(0, 6)
      .map((b) => `<div class="member-row"><span class="badge ${esc(b.severity)}">${esc(b.severity)}</span>
        <span><strong>${esc(b.title)}</strong><small>${esc(b.id)} · ${esc(b.assignee || "Unassigned")}</small></span>
        <b style="color:${BM.isOverdue(b) ? "#b3261e" : "#0b6e5d"}">${BM.isOverdue(b) ? "⏰ Breached" : "✓ On track"}</b></div>`).join("");
    const hours = { Critical: 24, High: 72, Medium: 168, Low: 336 };
    $("slaHeatmap").innerHTML = open.slice(0, 12).map((b) => {
      const ageH = (Date.now() - new Date(b.createdAt).getTime()) / 3600000;
      const left = Math.round(hours[b.severity] - ageH);
      const risk = BM.isOverdue(b) ? "hot" : left < hours[b.severity] * 0.25 ? "warm" : "cool";
      return `<div class="heat-cell ${risk}" title="${esc(b.title)}"><b>${esc(b.id)}</b><small>${left < 0 ? Math.abs(left) + "h over" : left + "h left"}</small></div>`;
    }).join("");
  }
  function renderIntegrations() {
    const tools = [
      ["🐙 GitHub", "Link commits & PRs to bugs", true],
      ["💬 Slack", "New bug alerts in channel", true],
      ["📋 ClickUp", "Sync tasks both ways", false],
      ["🎫 Jira", "Import issues", false],
      ["🟢 WhatsApp", "Critical bug alerts", false],
      ["✉️ Email", "Daily digest", true],
    ];
    $("integrationGrid").innerHTML = tools.map(([name, desc, on]) => `
      <article class="project-card" data-connected="${on}"><h3>${esc(name)}</h3><p>${desc}</p>
      <button type="button" class="${on ? "" : "ghost"}" data-integration="${esc(name)}">${on ? "✓ Connected" : "Connect"}</button>
      <small class="demo-note">Demo button — shows Connected for preview, not actually connected. Connect your account to enable.</small></article>`).join("");
    $("integrationGrid").querySelectorAll("[data-integration]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const connected = btn.textContent.includes("Connected");
        btn.textContent = connected ? "Connect" : "✓ Connected";
        btn.classList.toggle("ghost", connected);
        btn.closest("[data-connected]").dataset.connected = String(!connected); applyIntegrationTab();
        toast(`${btn.dataset.integration} ${connected ? "disconnected" : "connected"}`);
      }));
  }
  function applyIntegrationTab() {
    const label = document.querySelector("#integrationTabs button.active")?.textContent.trim() || "All";
    document.querySelectorAll("#integrationGrid [data-connected]").forEach((c) =>
      c.style.display = label === "Connected" ? (c.dataset.connected === "true" ? "" : "none")
        : label === "Available" ? (c.dataset.connected === "false" ? "" : "none") : "");
  }
  function renderInsights() {
    const open = bugs.filter(BM.isOpen);
    const critical = open.filter((b) => b.severity === "Critical").length;
    const readiness = Math.max(0, 100 - critical * 18 - open.filter((b) => BM.isOverdue(b)).length * 10);
    const triageHits = bugs.filter((b) => BM.suggestSeverity(b) === b.severity).length;
    const triageMatch = bugs.length ? Math.round(triageHits / bugs.length * 100) : 0;
    $("insightStats").innerHTML = `
      <div class="stat"><b>${triageMatch}%</b><span>Severity suggestion match</span><em class="trend">${triageHits}/${bugs.length} bugs</em></div>
      <div class="stat"><b>${readiness}%</b><span>Release readiness</span></div>
      <div class="stat"><b>${critical}</b><span>Critical open</span></div>
      <div class="stat"><b>${open.length}</b><span>Open bugs</span></div>
      <div class="stat"><b>${bugs.length}</b><span>Total tracked</span></div>`;
    const byProject = {};
    for (const b of bugs) byProject[b.project || "General"] = (byProject[b.project || "General"] || 0) + 1;
    const max = Math.max(...Object.values(byProject), 1);
    $("hotspotList").innerHTML = Object.entries(byProject).sort((a, b) => b[1] - a[1])
      .map(([project, count]) => `<div class="bar-row"><span class="bar-label">${esc(project)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${count / max * 100}%;background:${count === max ? "#b3261e" : "#7c3aed"}"></span></span>
        <strong class="bar-value">${count}</strong></div>`).join("");
    const clusters = [];
    for (let i = 0; i < bugs.length; i++) {
      for (let j = i + 1; j < bugs.length; j++) {
        if (BM.similarity(bugs[i], bugs[j]) >= 25) clusters.push([bugs[i], bugs[j]]);
      }
    }
    $("duplicateList").innerHTML = clusters.length
      ? clusters.slice(0, 4).map(([a, b]) =>
        `<div class="member-row"><span>🧬</span><span><strong>${esc(a.id)} ↔ ${esc(b.id)}</strong><small>${esc(a.title)} / ${esc(b.title)}</small></span><b>${BM.similarity(a, b)}%</b></div>`).join("")
      : '<p class="empty">No likely duplicates right now. 🎉</p>';
    const top = Object.entries(byProject).sort((a, b) => b[1] - a[1])[0];
    $("aiSummary").textContent =
      `This week: ${open.length} bugs open, ${critical} critical. ` +
      `Hottest area is ${top ? top[0] : "—"} with ${top ? top[1] : 0} reports. ` +
      `Release readiness is ${readiness}% — ${readiness >= 80 ? "safe to ship after a final check." : "fix critical and overdue bugs before releasing."}`;
  }

  function renderHeatmap() {
    const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
    const grid = Array.from({ length: 7 }, () => Array(12).fill(0));
    let total = 0;
    bugs.forEach((b) => {
      const when = heatMode === "resolved" ? b.resolvedAt : b.createdAt;
      if (!when) return;
      const d = new Date(when);
      grid[(d.getDay() + 6) % 7][Math.floor(d.getHours() / 2)] += 1; total += 1;
    });
    const max = Math.max(1, ...grid.flat());
    $("activityHeatmap").innerHTML = days.map((day, di) =>
      `<span class="heat-day">${day}</span>` + grid[di].map((v, h) =>
        `<span class="heat-sq lvl${v ? Math.min(4, Math.ceil(v / max * 4)) : 0}" title="${day} ${h * 2}:00–${h * 2 + 2}:00 · ${v} bug${v === 1 ? "" : "s"}"></span>`).join("")).join("");
    const note = $("heatTotal");
    if (note) note.textContent = `Total ${heatMode}: ${total}`;
  }
  function calendarHtml() {
    const now = new Date();
    const year = now.getFullYear(), month = now.getMonth();
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month+1, 0).getDate();
    const startDay = (first.getDay()+6)%7;
    const dueByDay = {};
    bugs.filter(BM.isOpen).forEach((b) => {
      const due = dueOf(b);
      if (due.getFullYear() === year && due.getMonth() === month)
        (dueByDay[due.getDate()] = dueByDay[due.getDate()] || []).push(b);
    });
    let cells = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=>`<b>${d}</b>`).join("");
    for(let i=0;i<startDay;i++) cells += "<span></span>";
    for(let d=1; d<=daysInMonth; d++){
      const today = d===now.getDate() ? " today" : "";
      const due = dueByDay[d] || [];
      const dot = due.length ? `<i class="cal-dot ${due.some(b=>b.severity==="Critical") ? "red" : "purple"}"></i>` : "";
      const title = due.length ? ` title="${esc(due.map(b=>b.id+" "+b.title).join(" · "))}"` : "";
      cells += `<span class="cal-day${today}"${title}>${d}${dot}${due.length ? `<small>${due.length}</small>` : ""}</span>`;
    }
    return cells;
  }
  function renderCalendar() {
    const label = new Date().toLocaleDateString([], {month:"long", year:"numeric"});
    if($("calendarMonth")) $("calendarMonth").textContent = label;
    if($("bigCalendarMonth")) $("bigCalendarMonth").textContent = label;
    if($("miniCalendar")) $("miniCalendar").innerHTML = calendarHtml();
    if($("bigCalendar")) $("bigCalendar").innerHTML = calendarHtml();
    const upcoming = bugs.filter(BM.isOpen)
      .map((b) => ({ b, due: dueOf(b) })).sort((x, y) => x.due - y.due);
    const weekEnd = Date.now() + 7 * DAY;
    const thisWeek = upcoming.filter(({ due }) => due.getTime() <= weekEnd).length;
    if($("deadlineCount")) $("deadlineCount").textContent =
      `${thisWeek} deadline${thisWeek === 1 ? "" : "s"} in the next 7 days`;
    if($("deadlineList")) $("deadlineList").innerHTML = upcoming.slice(0,5).map(({b, due})=>
      `<div class="member-row"><span class="badge ${esc(b.severity)}">${esc(b.severity)}</span><span><strong>${esc(b.title)}</strong><small>${esc(b.id)} · ${esc(b.assignee||"Unassigned")} · due ${due.toLocaleDateString([], {day:"numeric", month:"short", year:"numeric"})}</small></span></div>`).join("");
  }
  function renderWorkload() {
    const devs = MEMBERS.slice(0,5);
    $("workloadList").innerHTML = devs.map(m=>{
      const mine = bugs.filter(b=>b.assignee===m.name);
      const open = mine.filter(b=>b.status==="Open"||b.status==="Inbox").length;
      const prog = mine.filter(b=>b.status==="In Progress"||b.status==="In Review").length;
      const done = mine.filter(b=>!BM.isOpen(b)).length;
      const total = Math.max(mine.length, 1);
      return `<div class="workload-row">${avatarFor(m.name)}
        <span class="workload-name"><strong>${esc(m.name)}</strong><small>${esc(m.role)}</small></span>
        <span class="workload-bar"><i style="width:${open/total*100}%;background:#6d28d9"></i><i style="width:${prog/total*100}%;background:#c4b5fd"></i><i style="width:${done/total*100}%;background:#6ee7a8"></i></span>
        <b>${mine.length} bugs</b></div>`;
    }).join("");
  }
  function renderReports() {
    if(!$("reportStats")) return;
    $("reportStats").innerHTML = `
      <div class="stat"><b>${bugs.length}</b><span>Total bugs</span></div>
      <div class="stat"><b>${bugs.filter(BM.isOpen).length}</b><span>Open</span></div>
      <div class="stat"><b>${bugs.filter(b=>!BM.isOpen(b)).length}</b><span>Resolved</span></div>
      <div class="stat"><b>${bugs.filter(b=>BM.isOverdue(b)&&BM.isOpen(b)).length}</b><span>SLA overdue</span></div>`;
    // Trend: real daily new vs resolved counts, last 30 days.
    const dayKey = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
    const series = (pick) => Array.from({ length: 30 }, (_, i) => {
      const day = dayKey(Date.now() - (29 - i) * DAY);
      return bugs.filter((b) => pick(b) && dayKey(pick(b)) === day).length;
    });
    const toPath = (values, max) => values.map((v, i) =>
      `${i ? "L" : "M"}${(i / 29 * 600).toFixed(1)},${(200 - v / max * 170).toFixed(1)}`).join(" ");
    const newSeries = series((b) => b.createdAt);
    const resSeries = series((b) => b.resolvedAt);
    const trendMax = Math.max(...newSeries, ...resSeries, 1);
    if ($("trendNewPath")) $("trendNewPath").setAttribute("d", toPath(newSeries, trendMax));
    if ($("trendResolvedPath")) $("trendResolvedPath").setAttribute("d", toPath(resSeries, trendMax));
    const weekly = $("weeklyReport");
    if(weekly && $("reportsWeekly")) $("reportsWeekly").textContent = weekly.textContent;
  }

  function renderFunnel() {
    if(!$("funnelList")) return;
    const stages = BM.STATUSES || ["Inbox","Open","In Progress","In Review","Resolved","Closed"];
    const max = Math.max(1, bugs.length);
    $("funnelList").innerHTML = stages.map((stage,i)=>{
      const count = bugs.filter(b=>b.status===stage).length;
      const width = Math.max(18, count / max * 100);
      return `<div class="funnel-row"><span>${esc(stage)}</span>
        <span class="funnel-bar" style="width:${Math.max(28,width)}%">${count}</span></div>`;
    }).join("");
    if($("analyticsHeatmap")) $("analyticsHeatmap").innerHTML = $("activityHeatmap")?.innerHTML || "";
    if ($("reportTrend")) {
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
        return d;
      });
      const counts = days.map((d) => bugs.filter((b) => {
        const c = new Date(b.createdAt); c.setHours(0, 0, 0, 0);
        return c.getTime() === d.getTime();
      }).length);
      const maxC = Math.max(...counts, 1);
      $("reportTrend").innerHTML = counts.map((v, i) =>
        `<span class="trend-col" title="${days[i].toLocaleDateString([], { day: "numeric", month: "short" })}: ${v} new"><i style="height:${Math.max(4, v / maxC * 88)}px"></i><small>${days[i].toLocaleDateString([], { weekday: "short" })}</small><b>${v}</b></span>`).join("");
    }
    if($("reportSeverity")) $("reportSeverity").innerHTML = ["Critical","High","Medium","Low"].map(sev=>{
      const total = bugs.filter(b=>b.severity===sev).length;
      const done = bugs.filter(b=>b.severity===sev && !BM.isOpen(b)).length;
      const pct = total ? Math.round(done/total*100) : 0;
      return `<div class="bar-row"><span class="bar-label">${esc(sev)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
        <strong class="bar-value">${pct}%</strong></div>`;
    }).join("");
  }

  function renderAll() {
    renderDashboard();
    renderBugs();
    renderBoard();
    renderAnalytics();
    renderProjects();
    renderMembers();
    renderSprint();
    renderActivity();
    renderSla();
    renderIntegrations(); applyIntegrationTab(); updateWorkspaceCounts();
    renderInsights();
    renderHeatmap();
    renderCalendar();
    renderWorkload();
    renderReports();
    renderFunnel();
    const bugsNav = document.querySelector('[data-nav="bugs"]');
    if (bugsNav) bugsNav.innerHTML = `◎ My Bugs <span class="nav-badge">${bugs.filter(BM.isOpen).length}</span>`;
  renderWeekly();
  }

  // Filters
  $("filterStatus").innerHTML = `<option value="">All statuses</option>` +
    BM.STATUSES.map((s) => `<option>${esc(s)}</option>`).join("");
  $("filterSeverity").innerHTML = `<option value="">All severities</option>` +
    BM.SEVERITIES.map((s) => `<option>${esc(s)}</option>`).join("");
  ["bugSearch", "filterStatus", "filterSeverity", "filterProject", "bugSort"].forEach((id) =>
    $(id).addEventListener("input", renderBugs));

  // Duplicate check while typing
  const checkDupes = () => {
    const title = $("bugTitle").value.trim();
    if (title.length < 8) { $("dupeWarning").innerHTML = ""; return; }
    const dupes = BM.findDuplicates({ id: "new", title, description: $("bugDesc").value }, bugs);
    $("dupeWarning").innerHTML = dupes.length
      ? `<div class="dupe-warn">⚠️ Possible duplicate of ${dupes.map((d) => `<strong>${esc(d.bug.id)}</strong> "${esc(d.bug.title)}" (${d.score}% similar)`).join(", ")}. Check before submitting.</div>`
      : "";
  };
  $("bugTitle").addEventListener("input", checkDupes);
  $("bugDesc").addEventListener("input", checkDupes);

  $("submitBugBtn").addEventListener("click", () => {
    const title = $("bugTitle").value.trim();
    if (!title) { toast("Bug title is required"); return; }
    const bug = BM.createBug({
      title,
      description: $("bugDesc").value.trim(),
      steps: $("bugSteps").value.trim(),
      project: $("bugProject").value.trim() || "General",
      assignee: $("bugAssignee").value.trim() || "Unassigned",
      severity: $("bugSeverity").value,
      priority: $("bugPriority").value,
      tags: $("bugTags").value.split(",").map((t) => t.trim()).filter(Boolean),
    });
    bugs.unshift(bug);
    selectedId = bug.id;
    save();
    ["bugTitle", "bugDesc", "bugSteps", "bugTags"].forEach((id) => { $(id).value = ""; });
    $("dupeWarning").innerHTML = "";
    toast(`Bug reported: ${esc(bug.id)}`);
    showPage("bugs");
  });

  $("goReportBtn").addEventListener("click", () => showPage("report"));
  $("sampleBtn").addEventListener("click", () => {
    bugs = SAMPLES.map((b) => ({ ...b }));
    selectedId = null; save(); renderAll();
    toast("Sample data loaded");
  });
  $("exportBtn").addEventListener("click", () => {
    const rows = [["ID", "Title", "Project", "Severity", "Priority", "Status", "Assignee", "Urgency", "Created"],
      ...bugs.map((b) => [b.id, b.title, b.project, b.severity, b.priority, b.status,
        b.assignee, BM.urgencyScore(b), b.createdAt])];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "bugmark-bugs.csv";
    link.click();
    URL.revokeObjectURL(link.href);
    toast("Bugs exported as CSV");
  });

  const themeBtn = $("themeBtn");
  const applyTheme = (theme) => {
    document.documentElement.dataset.theme = theme;
    themeBtn.querySelector(".theme-knob").textContent = theme === "dark" ? "🌙" : "☀️";
    themeBtn.classList.toggle("dark", theme === "dark");
    localStorage.setItem("bugmark-theme", theme);
  };
  applyTheme(localStorage.getItem("bugmark-theme") || "light");
  themeBtn.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    renderAll();
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) =>
      entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add("visible"); }), { threshold: 0.05 });
    document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
  } else {
    document.querySelectorAll(".reveal").forEach((el) => el.classList.add("visible"));
  }

  document.addEventListener("click", (event) => {
    const btn = event.target.closest("button, .dock a");
    if (!btn || btn.disabled) return;
    const rect = btn.getBoundingClientRect();
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    const size = Math.max(rect.width, rect.height) * 2;
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
    btn.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);
  });

  // ── Extension / API connection ──────────────────────────────
  const apiInput = $("apiUrl");
  apiInput.value = localStorage.getItem("bugmark-api-url") || "http://localhost:8000";
  async function syncFromApi(showToast = true) {
    const base = apiInput.value.trim().replace(/\/$/, "");
    if (!base) return;
    localStorage.setItem("bugmark-api-url", base);
    try {
      const token = localStorage.getItem("bugmark-api-token") || "";
      const res = await fetch(`${base}/api/bugs`,
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
      if (!res.ok) throw new Error(String(res.status));
      const remote = await res.json();
      const known = new Set(bugs.map((b) => b.id));
      const fresh = remote.filter((b) => !known.has(b.id))
        .map((b) => BM.createBug({ ...b, status: b.status || "Inbox" }));
      bugs = [...fresh, ...bugs];
      save(); renderAll();
      $("apiStatus").textContent =
        `🟢 Connected to ${base} — ${remote.length} report(s) on the server, ${fresh.length} new in your inbox.`;
      if (showToast) toast(fresh.length ? `${fresh.length} new report(s) synced` : "Dashboard is up to date");
    } catch {
      $("apiStatus").textContent =
        "⚪ Extension offline — reports queue safely and sync when the API is reachable (login token required for sync).";
      if (showToast) toast("API not reachable yet");
    }
  }
  $("connectApiBtn").addEventListener("click", () => syncFromApi(true));
  syncFromApi(false);

  // ── Login & roles (DEMO ONLY) ───────────────────────────────
  // These accounts exist so the static GitHub Pages demo is explorable.
  // They are NOT security: real auth is the backend JWT API
  // (/api/auth/*, required for API reads/writes/deletes).
  const DEMO_USERS = {
    "lead@bugmark.app": { name: "Muneeb Asif", role: "Project Lead" },
    "dev@bugmark.app": { name: "Ali Raza", role: "Developer" },
    "tester@bugmark.app": { name: "Fatima Noor", role: "Tester" },
    "admin@bugmark.app": { name: "Admin", role: "Admin" },
  };
  window.BugMarkUser = JSON.parse(localStorage.getItem("bugmark-user") || "null");
  function applyUser() {
    const user = window.BugMarkUser;
    $("loginOverlay").classList.toggle("hidden", Boolean(user));
    if (user) {
      $("sideUser").innerHTML = `<span class="avatar">${esc(user.name.split(" ").map((w) => w[0]).join(""))}</span>
        <span><strong>${esc(user.name)}</strong><small><span class="role-badge">${esc(user.role)}</span>
        <a href="#" id="logoutLink" style="color:#c4b5fd">Log out</a></small></span>`;
      $("logoutLink").addEventListener("click", (e) => {
        e.preventDefault();
        localStorage.removeItem("bugmark-user");
        window.BugMarkUser = null;
        applyUser();
      });
      document.querySelector('[data-nav="report"]').style.display =
        user.role === "Developer" ? "none" : "";
      renderAll();
    }
  }
  function signIn(email, password) {
    const user = DEMO_USERS[email.trim().toLowerCase()];
    if (!user || password !== "demo123") {
      $("loginError").textContent = "Invalid email or password. Use a demo account below.";
      return;
    }
    window.BugMarkUser = { email, ...user };
    localStorage.setItem("bugmark-user", JSON.stringify(window.BugMarkUser));
    applyUser();
    toast(`Welcome, ${esc(user.name)} (${esc(user.role)})`);
  }
  $("loginBtn").addEventListener("click", () =>
    signIn($("loginEmail").value, $("loginPassword").value));
  $("demoBtn").addEventListener("click", () => signIn("lead@bugmark.app", "demo123"));
  document.querySelectorAll("[data-demo]").forEach((btn) =>
    btn.addEventListener("click", () => signIn(btn.dataset.demo, "demo123")));
  // Guest reporter: shareable link, no login
  const guestUrl = `${location.origin}${location.pathname}?guest=1#guest`;
  $("guestLink").value = guestUrl;
  $("copyGuestBtn").addEventListener("click", async () => {
    await navigator.clipboard.writeText(guestUrl).catch(() => {});
    toast("Guest link copied");
  });
  $("guestSubmitBtn").addEventListener("click", async () => {
    const title = $("guestTitle").value.trim();
    if (!title) { toast("Please describe what went wrong"); return; }
    const priority = $("guestPriority").value;
    const bug = BM.createBug({
      title,
      description: $("guestDesc").value.trim(),
      severity: priority[0].toUpperCase() + priority.slice(1),
      priority: { critical: "P0", high: "P1", medium: "P2", low: "P3" }[priority],
      status: "Inbox",
      reporter: $("guestName").value.trim() || "Guest",
      project: "Guest reports",
    });
    bugs = [bug, ...bugs];
    save(); renderAll();
    const base = (localStorage.getItem("bugmark-api-url") || "").replace(/\/$/, "");
    if (base) fetch(`${base}/api/bugs`, { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: bug.title, description: bug.description,
        priority, reporter: bug.reporter }) }).catch(() => {});
    $("guestTitle").value = ""; $("guestDesc").value = "";
    toast("Report sent — thank you! It is in the triage inbox.");
    showPage("board");
  });
  if (new URLSearchParams(location.search).has("guest")) {
    $("loginOverlay").classList.add("hidden");
  }
  if (new URLSearchParams(location.search).has("demo") && !window.BugMarkUser) {
    signIn("lead@bugmark.app", "demo123");
  }

  applyUser();
  if (new URLSearchParams(location.search).has("guest")) {
    $("loginOverlay").classList.add("hidden");
  }

  $("workspaceSelect")?.addEventListener("change", () => {
    renderAll();
    toast("Workspace switched");
  });
  $("inviteBtn")?.addEventListener("click", () => {
    const email = $("inviteEmail").value.trim();
    if (!email.includes("@")) { toast("Enter a valid email"); return; }
    $("inviteNote").textContent = `Invite sent to ${email} with guest reporter link.`;
    $("inviteEmail").value = "";
    toast("Invite sent");
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("searchOverlay").hidden = false;
      $("globalSearch").focus();
      renderSearch("");
    }
    if (e.key === "Escape") $("searchOverlay").hidden = true;
  });
  $("searchOverlay")?.addEventListener("click", (e) => {
    if (e.target === $("searchOverlay")) $("searchOverlay").hidden = true;
  });
  function renderSearch(query) {
    const q = query.toLowerCase();
    const pages = PAGES.filter((p) => p.includes(q));
    const hits = bugs.filter((b) => `${esc(b.id)} ${esc(b.title)} ${b.project}`.toLowerCase().includes(q)).slice(0, 6);
    $("searchResults").innerHTML =
      pages.map((p) => `<button type="button" data-goto="${esc(p)}">📄 ${esc(p)}</button>`).join("") +
      hits.map((b) => `<button type="button" data-bug="${esc(b.id)}">📍 ${esc(b.id)} ${esc(b.title)}</button>`).join("") ||
      '<p class="empty">No results</p>';
    $("searchResults").querySelectorAll("[data-goto]").forEach((btn) =>
      btn.addEventListener("click", () => { $("searchOverlay").hidden = true; showPage(btn.dataset.goto); }));
    $("searchResults").querySelectorAll("[data-bug]").forEach((btn) =>
      btn.addEventListener("click", () => {
        $("searchOverlay").hidden = true;
        selectedId = btn.dataset.bug;
        showPage("bugs");
      }));
  }
  $("globalSearch")?.addEventListener("input", (e) => renderSearch(e.target.value));

  const MESSAGES = [
    ["Marcus Lee", "CS", "09:41", "Report CSV export now includes all 12 columns — ready to share with the client."],
    ["Ali Raza", "Developer", "09:44", "Login crash fix is in review, please test @Fatima"],
    ["Fatima Noor", "Tester", "09:52", "Verified on staging ✓ moving BUG-101 to Resolved"],
    ["Muneeb Asif", "Project Lead", "10:03", "Checkout bug is top priority today team — SLA ends in 5h"],
    ["Ayesha Khan", "Tester", "10:15", "New guest report came in from the website, triaged as High"],
  ];
  function renderMessages() {
    $("messageThread").innerHTML = MESSAGES.map(([who, role, time, text]) =>
      `<div class="message">${avatarFor(who)}<span>
        <strong>${esc(who)}</strong> <em class="msg-role">${esc(role)}</em> <small class="msg-time">${esc(time)}</small>
        <p>${esc(text)}</p></span></div>`).join("");
    $("messageThread").scrollTop = $("messageThread").scrollHeight;
  }
  renderMessages();
  $("sendMessageBtn")?.addEventListener("click", () => {
    const text = $("messageInput").value.trim();
    if (!text) return;
    MESSAGES.push([window.BugMarkUser?.name || "Muneeb Asif", window.BugMarkUser?.role || "Project Lead", new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}), text]);
    $("messageInput").value = "";
    renderMessages();
    toast("Message sent to team");
  });
  $("dashSearchBtn")?.addEventListener("click", () => {
    $("searchOverlay").hidden = false;
    $("globalSearch").focus();
    renderSearch("");
  });
  $("dashReportBtn")?.addEventListener("click", () => showPage("report"));

  const WORKSPACE_PROJECTS = {
    "Mobile App": ["Android App","iOS App","Push Service","Offline Sync","App Analytics"],
    "Web Platform": ["Customer Portal","Admin Dashboard","Landing Pages","SEO Tools","Web Analytics"],
    "API & Backend": ["Auth Service","Payments API","Search Service","Notifications","File Storage"],
    "Design System": ["UI Components","Icons Library","Brand Kit","Design Tokens","Prototypes"],
    "E-commerce": ["Storefront","Cart & Checkout","Orders","Inventory","Seller Center"],
  };
  function updateWorkspaceCounts() {
    document.querySelectorAll(".workspace-list [data-ws]").forEach((btn) => {
      const name = btn.dataset.wsName || btn.textContent.replace(/[0-9]/g, "").trim();
      btn.dataset.wsName = name;
      const count = bugs.filter((b) => b.project === name).length
        + lsGet("bugmark-projects", []).filter((p) => p.workspace === name).length;
      const badge = btn.querySelector("b"); if (badge) badge.textContent = count;
    });
  }
  function deleteWorkspaceByName(name) {
    if (!name) return toast("First click a workspace to select it, then delete.");
    if (!confirm(`Delete workspace "${esc(name)}"?`)) return false;
    document.querySelectorAll(".workspace-list [data-ws]").forEach((btn) => {
      if ((btn.dataset.wsName || btn.textContent.replace(/[0-9]/g, "").trim()) === name) btn.remove();
    });
    lsSet("bugmark-workspaces", lsGet("bugmark-workspaces", []).filter((x) => x !== name));
    lsSet("bugmark-deleted-workspaces", [...new Set([...lsGet("bugmark-deleted-workspaces", []), name])]);
    if (selectedWorkspace === name) selectedWorkspace = null;
    $("workspaceModal")?.classList.add("hidden");
    toast("Workspace deleted: " + name);
    return true;
  }
  const TEAM = ["Ali Raza","Fatima Noor","Sara Khan","Hassan Tariq","Ahmed Khan","Ayesha Malik","Bilal Ahmed","Zainab Tariq","Usman Ghani","Hira Shahid","Omar Farooq","Maryam Aslam","Hamza Iqbal","Noor Fatima"];
  document.querySelector(".workspace-list")?.addEventListener("click", (event) => { const btn = event.target.closest("[data-ws]"); if (!btn) return;
    const select = $("workspaceSelect");
    if (select) select.value = btn.dataset.ws;
    renderAll();
    const wsName = btn.dataset.wsName || btn.textContent.replace(/[0-9]/g,"").trim();
    selectedWorkspace = wsName;
    $("workspaceTitle").textContent = wsName + " — Projects";
    const wsBugs = bugs.filter((b) => b.project === wsName);
    const wsDone = wsBugs.length ? Math.round(wsBugs.filter((b) => !BM.isOpen(b)).length / wsBugs.length * 100) : 0;
    const wsTeam = [...new Set(wsBugs.map((b) => b.assignee).filter(Boolean))];
    $("workspaceProjects").innerHTML = ((WORKSPACE_PROJECTS[wsName]||[]).map((p,i)=>{
      const own = bugs.filter((b) => b.project === p);
      const items = own.length ? own : wsBugs;
      const done = items.length ? Math.round(items.filter((b) => !BM.isOpen(b)).length / items.length * 100) : 0;
      const team = [...new Set(items.map((b) => b.assignee).filter(Boolean))];
      return `<article class="project-card" data-modal-project="${esc(p)}"><h3>📁 ${esc(p)}</h3><p class="note">Team: ${esc(team.join(", ") || "Unassigned")}</p><p class="note">Bugs reported: ${items.length} · Finished: ${done}%</p><div class="progress"><i style="width:${done}%"></i></div></article>`;
    }).join("")) + `<article class="project-card"><h3>➕ Create project in ${esc(wsName)}</h3><p class="note">Add a new project and assign team members from Projects page.</p><input id="modalProjectName" type="text" placeholder="Project name"><button type="button" class="btn" id="modalCreateProject">Create project</button>
      <button type="button" class="btn ghost" id="modalDeleteWorkspace">Delete this workspace</button></article>`;
    $("workspaceModal").classList.remove("hidden");
    $("modalDeleteWorkspace")?.addEventListener("click",()=>deleteWorkspaceByName(wsName));
    $("modalCreateProject")?.addEventListener("click",()=>{
      const n=$("modalProjectName").value.trim(); if(!n) return toast("Please enter a project name");
      const card=document.createElement("article");card.className="project-card";
      card.innerHTML=`<h3>📁 ${esc(n)}</h3><p class="note">Team: Ali Raza, Fatima Noor</p><p class="note">Bugs reported: 0 · Finished: 0%</p><div class="progress"><i style="width:0%"></i></div>`;
      $("workspaceProjects").prepend(card);
      const savedP=JSON.parse(localStorage.getItem("bugmark-projects")||"[]");savedP.push({name:n,workspace:wsName,assignees:["Ali Raza","Fatima Noor"]});localStorage.setItem("bugmark-projects",JSON.stringify(savedP));
      toast("Project created: "+n);
    });
    const h=document.querySelector("#projects h2"); if(h) h.textContent="🗂️ Projects — "+btn.textContent.trim();
    document.querySelectorAll("#workspaceProjects [data-modal-project]").forEach(card=>card.addEventListener("click",()=>{
      const name = card.dataset.modalProject;
      const items = bugs.filter((b) => b.project === wsName || b.project === name);
      const open = items.filter(BM.isOpen);
      const byPerson = {};
      items.forEach((b) => { byPerson[b.assignee || "Unassigned"] = (byPerson[b.assignee || "Unassigned"] || 0) + 1; });
      $("workspaceTitle").textContent = "📁 " + name;
      $("workspaceProjects").innerHTML = `<article class="project-card">
        <h3>${esc(name)}</h3>
        <p class="note">${esc(card.querySelector(".note")?.textContent || "")}</p>
        <p class="note">Workspace: ${esc(wsName)} · ${items.length} bugs in workspace · ${open.length} open</p>
        <p><strong>Team members</strong></p>
        <p class="note">${Object.entries(byPerson).map(([n,c])=>`${esc(n)} — ${c} bugs`).join("<br>") || "No bugs assigned yet"}</p>
        <p><strong>Recent bugs</strong></p>
        <p class="note">${items.slice(0,6).map(b=>`${esc(b.id)} ${esc(b.title)} · ${esc(b.severity)} · ${esc(b.status)}`).join("<br>") || "No bugs reported yet"}</p>
        <button type="button" class="btn" onclick="document.getElementById('workspaceModal').classList.add('hidden')">Close</button>
      </article>`;
    }));
  });
  const showInfo=(title,body)=>{$("infoTitle").textContent=title;$("infoBody").textContent=body;$("infoModal").classList.remove("hidden")};
  (function restoreSaved(){
    lsGet("bugmark-deleted-workspaces", []).forEach((name) =>
      document.querySelectorAll(".workspace-list [data-ws]").forEach((btn) => {
        if (btn.textContent.replace(/[0-9]/g, "").trim() === name) btn.remove();
      }));
    JSON.parse(localStorage.getItem("bugmark-workspaces")||"[]").forEach(n=>{const li=document.createElement("button");li.type="button";li.dataset.ws="all";li.innerHTML=`<i class="dot" style="background:#22c55e"></i>${esc(n)} <b>0</b>`;document.querySelector(".workspace-list").appendChild(li);const opt=document.createElement("option");opt.textContent=n;$("projectWorkspace")?.appendChild(opt)});
    const role=(window.BugMarkUser||{}).role;
    if(role==="Developer"||role==="Tester"){["createWorkspace","deleteWorkspace","createProject"].forEach(id=>{const el=$(id);if(el)el.style.display="none"})}
  })();
  $("createWorkspace")?.addEventListener("click",()=>{const n=$("newWorkspace").value.trim();if(!n)return toast("Please enter a workspace name");const li=document.createElement("button");li.type="button";li.dataset.ws="all";li.dataset.wsName=n;li.innerHTML=`<i class="dot" style="background:#22c55e"></i>${esc(n)} <b>0</b>`;document.querySelector(".workspace-list").appendChild(li);const opt=document.createElement("option");opt.textContent=n;$("projectWorkspace").appendChild(opt);lsSet("bugmark-deleted-workspaces",lsGet("bugmark-deleted-workspaces",[]).filter(x=>x!==n));$("newWorkspace").value="";const saved=JSON.parse(localStorage.getItem("bugmark-workspaces")||"[]");saved.push(n);localStorage.setItem("bugmark-workspaces",JSON.stringify(saved));toast("Workspace created: "+n)});
  $("deleteWorkspace")?.addEventListener("click",()=>deleteWorkspaceByName(selectedWorkspace));
  $("createProject")?.addEventListener("click",()=>{
    const n=$("newProject").value.trim(); if(!n) return toast("Please enter a project name");
    const assignees=[...document.querySelectorAll("#devChecks input:checked")].map(i=>i.value);
    lsSet("bugmark-deleted-projects", lsGet("bugmark-deleted-projects", []).filter(x=>x!==n));
    const savedP=lsGet("bugmark-projects",[]).filter(p=>p.name!==n);
    savedP.push({name:n,workspace:$("projectWorkspace").value,assignees});
    lsSet("bugmark-projects",savedP);
    $("newProject").value=""; renderProjects(); updateWorkspaceCounts();
    toast("Project created: "+n);
  });
  $("bellBtn")?.addEventListener("click", () => {
    const crit = bugs.filter((b) => BM.isOpen(b) && b.severity === "Critical").length;
    const overdue = bugs.filter((b) => BM.isOverdue(b)).length;
    const inbox = bugs.filter((b) => b.status === "Inbox").length;
    showInfo("Notifications",
      `${crit} critical bug(s) open. SLA overdue: ${overdue}. Inbox waiting for triage: ${inbox}.`);
  });
  $("helpBtn")?.addEventListener("click",()=>showInfo("Help & Support","Report bugs from the Chrome extension, triage them in My Bugs, and track fixes on the Board. Press Ctrl+K to search."));
  $("upgradeBtn")?.addEventListener("click",()=>showInfo("BugMark Pro","Pro plan will be available soon. Advanced analytics, forecasting and unlimited workspaces are coming."));
  $("infoClose")?.addEventListener("click",()=>$("infoModal").classList.add("hidden"));
  $("infoModal")?.addEventListener("click",(e)=>{if(e.target.id==="infoModal")e.target.classList.add("hidden")});
  $("topSearchBtn")?.addEventListener("click", () => {
    $("searchOverlay").hidden = false; $("globalSearch").focus(); renderSearch("");
  });
  $("topNewBugBtn")?.addEventListener("click", () => showPage("report"));
  document.querySelectorAll(".tabs").forEach((tabs) => {
    tabs.querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
      tabs.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const label = btn.textContent.trim();
      if (tabs.id === "bugTabs") {
        const search = $("bugSearch");
        if (search) {
          search.value = label === "My Bugs" ? (window.BugMarkUser?.name || "") : label === "All Bugs" ? "" : label === "Project" ? "Web" : "";
          search.dispatchEvent(new Event("input"));
        }
        toast(label === "Test Run" ? "Test Run: bugs verified by testers" : label === "Insights" ? "Insights: see Analytics page" : label);
        if (label === "Insights") showPage("analytics");
      } else if (tabs.id === "projectTabs") { applyProjectTab(); toast(label); }
      else if (tabs.id === "integrationTabs") { applyIntegrationTab(); toast(label); }
      else toast(label);
    }));
  });

  $("last7Btn")?.addEventListener("click",()=>toast("Showing last 7 days"));
  $("regenKeyBtn")?.addEventListener("click",()=>toast("New API key generated (demo)"));
  $("webhookBtn")?.addEventListener("click",()=>toast($("webhookUrl")?.value?"Webhook saved (demo)":"Please enter a webhook URL"));
  $("scheduleReportBtn")?.addEventListener("click",()=>toast("Weekly report scheduled for Monday 9 AM (demo)"));
  $("exportCsvBtn")?.addEventListener("click",()=>$("exportBtn")?.click());
  $("exportPdfBtn")?.addEventListener("click",()=>window.print());
  document.querySelectorAll("[data-heat-mode]").forEach((el) =>
    el.addEventListener("click", () => {
      heatMode = el.dataset.heatMode;
      document.querySelectorAll("[data-heat-mode]").forEach((x) =>
        x.classList.toggle("active", x === el));
      renderHeatmap();
      if ($("analyticsHeatmap")) $("analyticsHeatmap").innerHTML = $("activityHeatmap")?.innerHTML || "";
    }));
  updateWorkspaceCounts();
  showPage(location.hash.slice(1) || "dashboard", false);
})();
