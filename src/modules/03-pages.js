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
      <button type="button" class="btn ghost" data-close-modal="workspaceModal">Close</button>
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
      <div class="stat"><b>${bugs.length}</b><span>Bugs in scope</span></div>
      <div class="stat"><b>${donePoints}/${totalPoints}</b><span>Story points done</span></div>
      <div class="stat"><b>${open.length}</b><span>Bugs remaining</span></div>
      <div class="stat"><b>${totalPoints ? Math.round(donePoints / totalPoints * 100) : 0}%</b><span>Sprint progress</span></div>`;
    // Real burndown: open bugs at end of each of the last 10 days,
    // reconstructed from createdAt/resolvedAt events.
    const days = 10;
    $("burndown").innerHTML = Array.from({ length: days }, (_, i) => {
      const dayEnd = Date.now() - (days - 1 - i) * DAY;
      const actual = bugs.filter((b) => new Date(b.createdAt).getTime() <= dayEnd
        && (!b.resolvedAt || new Date(b.resolvedAt).getTime() > dayEnd)).length;
      const ideal = Math.round(bugs.length * (1 - i / (days - 1)));
      const h = Math.max(6, actual / Math.max(1, bugs.length) * 120);
      return `<div class="burn-col" title="Day ${i + 1}: ${actual} remaining (ideal ${ideal})">
        <span class="burn-bar" style="height:${h}px"></span><small>${i + 1}</small></div>`;
    }).join("");
    const devs = MEMBERS.filter((m) => m.role === "Developer" || m.role === "Project Lead");
    $("capacityList").innerHTML = devs.map((m) => {
      const load = open.filter((b) => b.assignee === m.name).reduce((sum, b) => sum + pointsFor(b), 0);
      const maxLoad = Math.max(1, ...devs.map((d) => open.filter((b) => b.assignee === d.name).reduce((sum, b) => sum + pointsFor(b), 0)));
      const pct = Math.min(100, load / maxLoad * 100);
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
    const overdue = open.filter(isOverdue);
    const cb = $("slaBusinessHours"); if (cb) cb.checked = Boolean(slaOpts.businessHours);
    const critByAssignee = {};
    open.filter((b) => b.severity === "Critical").forEach((b) => { critByAssignee[b.assignee || "Unassigned"] = (critByAssignee[b.assignee || "Unassigned"] || 0) + 1; });
    const onCall = Object.entries(critByAssignee).sort((a, b) => b[1] - a[1])[0]?.[0] || "Unassigned";
    $("slaStats").innerHTML = `
      <div class="stat"><b>${overdue.length}</b><span>Breached</span></div>
      <div class="stat"><b>${open.length - overdue.length}</b><span>Within SLA</span></div>
      <div class="stat"><b>${open.length ? Math.round((open.length - overdue.length) / open.length * 100) : 100}%</b><span>SLA compliance</span></div>
      <div class="stat"><b>${esc(onCall)}</b><span>On-call (most critical)</span></div>`;
    const responded = bugs.filter((b) => (b.comments || []).length);
    const respHours = responded.map((b) => (new Date(b.comments[0].at) - new Date(b.createdAt)) / 36e5).filter((h) => h >= 0);
    const resHours = bugs.filter((b) => b.resolvedAt).map((b) => (new Date(b.resolvedAt) - new Date(b.createdAt)) / 36e5);
    const avg = (xs) => xs.length ? `${Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10}h` : "—";
    if ($("slaAvgResponse")) $("slaAvgResponse").textContent = avg(respHours);
    if ($("slaAvgResolution")) $("slaAvgResolution").textContent = avg(resHours);
    if ($("slaResponded")) $("slaResponded").textContent = bugs.length ? `${Math.round(responded.length / bugs.length * 100)}%` : "—";
    if ($("slaOnCall")) $("slaOnCall").textContent = onCall;
    if ($("slaOnCallNote")) $("slaOnCallNote").textContent = `On-call derived from open critical load: ${onCall}. Escalate → notify → time remaining shown per bug above.`;
    $("slaList").innerHTML = open
      .sort((x, y) => BM.urgencyScore(y) - BM.urgencyScore(x)).slice(0, 6)
      .map((b) => `<div class="member-row"><span class="badge ${esc(b.severity)}">${esc(b.severity)}</span>
        <span><strong>${esc(b.title)}</strong><small>${esc(b.id)} · ${esc(b.assignee || "Unassigned")}</small></span>
        <b style="color:${isOverdue(b) ? "#b3261e" : "#0b6e5d"}">${isOverdue(b) ? "⏰ Breached" : "✓ On track"}</b></div>`).join("");
    const hours = { Critical: 24, High: 72, Medium: 168, Low: 336 };
    $("slaHeatmap").innerHTML = open.slice(0, 12).map((b) => {
      const ageH = (Date.now() - new Date(b.createdAt).getTime()) / 3600000;
      const left = Math.round(hours[b.severity] - BM.slaAgeHours(b, new Date(), slaOpts));
      const risk = isOverdue(b) ? "hot" : left < hours[b.severity] * 0.25 ? "warm" : "cool";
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
      <div class="stat"><b>${readiness}%</b><span>Release readiness (100 −18/critical −10/overdue)</span></div>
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
    const view = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
    const year = view.getFullYear(), month = view.getMonth();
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
      const today = calOffset === 0 && d===now.getDate() ? " today" : "";
      const due = dueByDay[d] || [];
      const dot = due.length ? `<i class="cal-dot ${due.some(b=>b.severity==="Critical") ? "red" : "purple"}"></i>` : "";
      const title = due.length ? ` title="${esc(due.map(b=>b.id+" "+b.title).join(" · "))}"` : "";
      cells += `<span class="cal-day${today}"${title}>${d}${dot}${due.length ? `<small>${due.length}</small>` : ""}</span>`;
    }
    return cells;
  }
  function renderCalendar() {
    const viewDate = new Date(); viewDate.setMonth(viewDate.getMonth() + calOffset);
    const label = viewDate.toLocaleDateString([], {month:"long", year:"numeric"});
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
