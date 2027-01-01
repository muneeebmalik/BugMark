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
  SAMPLES.forEach((b,i)=>{SAMPLES[i]=BM.createBug({...b, sample:true})});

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
  const slaOpts = { businessHours: localStorage.getItem("bugmark-sla-business") === "1" };
  const isOverdue = (b) => BM.isOverdue(b, new Date(), slaOpts);
  let heatMode = "created";
  let calOffset = 0; // months from current, for calendar navigation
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
