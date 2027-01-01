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
    // Render the visible page (plus dashboard widgets it shares) instead of
    // rebuilding every page on every click — keeps focus/scroll and is faster.
    const active = document.querySelector(".page.active")?.dataset.page || "dashboard";
    const byPage = {
      dashboard: () => { renderDashboard(); renderHeatmap(); renderCalendar(); renderWorkload(); },
      bugs: renderBugs, board: renderBoard,
      analytics: () => { renderAnalytics(); renderHeatmap(); renderFunnel(); renderWeekly(); },
      projects: renderProjects, members: renderMembers, sprint: renderSprint,
      activity: renderActivity, sla: renderSla,
      integrations: () => { renderIntegrations(); applyIntegrationTab(); },
      insights: renderInsights, calendar: renderCalendar,
      reports: () => { renderReports(); renderFunnel(); renderWeekly(); },
      report: () => {}, guest: () => {},
    };
    (byPage[active] || renderDashboard)();
    updateWorkspaceCounts();
    const bugsNav = document.querySelector('[data-nav="bugs"]');
    if (bugsNav) bugsNav.innerHTML = `◎ ${document.documentElement.lang === "ur" ? "میرے بگز" : "My Bugs"} <span class="nav-badge">${bugs.filter(BM.isOpen).length}</span>`;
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
      workspace: BM.workspaceForProject($("bugProject").value.trim()) || "Default",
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
  const updateSampleBadge = () => {
    const el = $("sampleBadge"); if (!el) return;
    const hidden = lsGet("bugmark-sample-hidden", false);
    const n = bugs.filter((b) => b.sample).length;
    el.textContent = hidden ? "Sample data hidden."
      : n ? `Showing ${n} sample/demo bugs — hide or clear them anytime.` : "";
    const t = $("sampleToggleBtn"); if (t) t.textContent = hidden ? "Show sample data" : "Hide sample data";
  };
  $("sampleBtn").addEventListener("click", () => {
    const real = bugs.filter((b) => !b.sample);
    bugs = [...SAMPLES.map((b) => ({ ...b })), ...real];
    lsSet("bugmark-sample-hidden", false); lsSet("bugmark-sample-stash", []);
    selectedId = null; save(); renderAll(); updateSampleBadge();
    toast("Sample data loaded");
  });
  $("sampleToggleBtn")?.addEventListener("click", () => {
    if (lsGet("bugmark-sample-hidden", false)) {
      bugs = [...lsGet("bugmark-sample-stash", []).map((b) => BM.createBug(b)), ...bugs];
      lsSet("bugmark-sample-stash", []); lsSet("bugmark-sample-hidden", false);
      toast("Sample data shown");
    } else {
      lsSet("bugmark-sample-stash", bugs.filter((b) => b.sample));
      bugs = bugs.filter((b) => !b.sample);
      lsSet("bugmark-sample-hidden", true);
      toast("Sample data hidden");
    }
    save(); renderAll(); updateSampleBadge();
  });
  $("sampleClearBtn")?.addEventListener("click", () => {
    if (!confirm("Clear all sample/demo bugs permanently? Your own bugs stay.")) return;
    bugs = bugs.filter((b) => !b.sample);
    lsSet("bugmark-sample-stash", []); lsSet("bugmark-sample-hidden", false);
    save(); renderAll(); updateSampleBadge();
    toast("Sample data cleared");
  });
  $("exportBtn").addEventListener("click", () => {
    const rows = [["ID", "Title", "Project", "Severity", "Priority", "Status", "Assignee", "Urgency", "Created"],
      ...bugs.map((b) => [b.id, b.title, b.project, b.severity, b.priority, b.status,
        b.assignee, BM.urgencyScore(b), b.createdAt])];
    const csvCell = (v) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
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
  apiInput.value = localStorage.getItem("bugmark-api-url") || ""; // no default: user enters their backend URL
  async function syncFromApi(showToast = true) {
    const base = apiInput.value.trim().replace(/\/$/, "");
    if (!base) return;
    localStorage.setItem("bugmark-api-url", base);
    try {
      const token = sessionStorage.getItem("bugmark-api-token") || ""; localStorage.removeItem("bugmark-api-token");
      const res = await fetch(`${base}/api/bugs`,
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
      if (!res.ok) throw new Error(String(res.status));
      const remote = await res.json();
      const byId = new Map(bugs.map((b) => [b.id, b]));
      const fresh = [];
      for (const r of remote) {
        const local = byId.get(r.id);
        if (!local) { const nb = BM.createBug({ ...r, status: r.status || "Inbox" }); byId.set(r.id, nb); fresh.push(nb); }
        else if (new Date(r.updatedAt || 0) > new Date(local.updatedAt || 0)
                 && (r.version || 1) >= (local.version || 1)) {
          byId.set(r.id, BM.createBug({ ...local, ...r }));
        }
      }
      bugs = [...byId.values()];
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
    if ($("guestWebsite")?.value.trim()) { // honeypot: bot filled hidden field
      toast("Report sent — thank you!"); return;
    }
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
      project: "Guest reports", workspace: "E-commerce",
    });
    bugs = [bug, ...bugs];
    save(); renderAll();
    const base = (localStorage.getItem("bugmark-api-url") || "").replace(/\/$/, "");
    if (base) fetch(`${base}/api/bugs`, { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: bug.title, description: bug.description,
        priority, reporter: bug.reporter, website: $("guestWebsite")?.value || "" }) })
        .then((r) => r.json()).then((d) => {
          if (d.trackingId && $("guestTracking"))
            $("guestTracking").textContent = `Tracking ID: ${d.trackingId} — quote this ID to follow up.`;
        }).catch(() => {});
    $("guestTitle").value = ""; $("guestDesc").value = "";
    if ($("guestTracking")) $("guestTracking").textContent =
      `Tracking ID: ${bug.id} — quote this ID to follow up.`;
    toast(`Report sent — tracking ID ${bug.id}`);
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
    $("inviteNote").textContent = `Demo only — no email is sent. Share the guest reporter link with ${email} manually.`;
    $("inviteEmail").value = "";
    toast("Demo invite noted — share the guest link manually");
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("searchOverlay").hidden = false;
      $("globalSearch").focus();
      renderSearch("");
