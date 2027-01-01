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

  const WORKSPACE_PROJECTS = BM.WORKSPACE_PROJECTS; // canonical registry (engine)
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
    const orphans = bugs.filter((b) => b.workspace === name).length
      + lsGet("bugmark-projects", []).filter((p) => p.workspace === name).length;
    if (!confirm(`Delete workspace "${name}"?${orphans ? ` ${orphans} bug(s)/project(s) inside will be moved to Default/General.` : ""}`)) return false;
    bugs = bugs.map((b) => b.workspace === name
      ? BM.createBug({ ...b, workspace: "Default", project: "General" }) : b);
    lsSet("bugmark-projects", lsGet("bugmark-projects", []).map((p) =>
      p.workspace === name ? { ...p, workspace: "Default" } : p));
    save();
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
      const savedP=JSON.parse(localStorage.getItem("bugmark-projects")||"[]");savedP.push({name:n,workspace:wsName,workspaceId:BM.slugId(wsName),projectId:BM.slugId(n),assignees:["Ali Raza","Fatima Noor"]});localStorage.setItem("bugmark-projects",JSON.stringify(savedP));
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
        <button type="button" class="btn" data-close-modal="workspaceModal">Close</button>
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
    const wsChoice = $("projectWorkspace").value;
    const owner = BM.workspaceForProject(n);
    if (owner && owner !== wsChoice) return toast(`"${n}" belongs to workspace "${owner}"`);
    savedP.push({name:n,workspace:wsChoice,workspaceId:BM.slugId(wsChoice),
      projectId:BM.slugId(n),assignees});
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
  document.addEventListener("click", (e) => {
    const closer = e.target.closest("[data-close-modal]");
    if (closer) $(closer.dataset.closeModal)?.classList.add("hidden");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
    if (!typing && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "c") showPage("report");
    if (!typing && e.key === "/") { e.preventDefault(); $("searchOverlay").hidden = false; $("globalSearch").focus(); renderSearch(""); }
  });
  $("backupBtn")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ version: STORE_VERSION, exportedAt: new Date().toISOString(), bugs }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = "bugmark-backup.json"; link.click();
    URL.revokeObjectURL(link.href); toast("Backup downloaded");
  });
  $("restoreInput")?.addEventListener("change", async (e) => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      const list = Array.isArray(data) ? data : data.bugs;
      if (!Array.isArray(list)) throw new Error("bad backup");
      bugs = list.map((b) => BM.createBug(b)); save(); renderAll();
      toast(`Restored ${bugs.length} bugs from backup`);
    } catch { toast("That file is not a valid BugMark backup"); }
  });
  updateSampleBadge();
  window.addEventListener("error", (e) => {
    console.error(e.error || e.message);
    toast("Something went wrong in this view — your data is saved.");
  });
  $("calPrevBtn")?.addEventListener("click", () => { calOffset -= 1; renderCalendar(); });
  $("calNextBtn")?.addEventListener("click", () => { calOffset += 1; renderCalendar(); });
  $("slaBusinessHours")?.addEventListener("change", (e) => {
    slaOpts.businessHours = e.target.checked;
    localStorage.setItem("bugmark-sla-business", e.target.checked ? "1" : "0");
    renderAll();
    toast(e.target.checked ? "SLA: business hours (Mon–Fri 9–17)" : "SLA: wall-clock hours");
  });
  // Urdu/RTL toggle: translates nav + headings, flips direction, persists.
  const UR = { Dashboard: "ڈیش بورڈ", "My Bugs": "میرے بگز", Projects: "منصوبے",
    Analytics: "تجزیات", Calendar: "کیلنڈر", Team: "ٹیم", Reports: "رپورٹس",
    Integrations: "انضمام", Board: "بورڈ", Sprint: "سپرنٹ", Activity: "سرگرمی",
    "Smart Insights": "اسمارٹ بصیرت", "Guest link": "مہمان لنک", Report: "رپورٹ" };
  const applyLang = (lang) => {
    document.documentElement.lang = lang === "ur" ? "ur" : "en";
    document.documentElement.dir = lang === "ur" ? "rtl" : "ltr";
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (!a.dataset.en) a.dataset.en = a.textContent.replace(/[^A-Za-z ]/g, "").trim();
      const label = lang === "ur" ? (UR[a.dataset.en] || a.dataset.en) : a.dataset.en;
      const icon = a.querySelector(".nav-icon")?.outerHTML || "";
      const badge = a.querySelector(".nav-badge")?.outerHTML || "";
      a.innerHTML = `${icon}${label} ${badge}`;
    });
    localStorage.setItem("bugmark-lang", lang);
  };
  applyLang(localStorage.getItem("bugmark-lang") || "en");
  $("langBtn")?.addEventListener("click", () =>
    applyLang(document.documentElement.lang === "ur" ? "en" : "ur"));
  updateWorkspaceCounts();
  showPage(location.hash.slice(1) || "dashboard", false);
})();
