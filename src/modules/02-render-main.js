
  function badge(bug) {
    return `<span class="badge ${sevClass(bug.severity)}">${esc(bug.severity)}</span>`;
  }

  function renderDashboard() {
    const s = BM.stats(bugs);
    $("statTotal").textContent = s.total;
    $("statOpen").textContent = s.open;
    $("statCritical").textContent = s.criticalOpen;
    $("statOverdue").textContent = bugs.filter(isOverdue).length;
    const weekAgo = Date.now() - 7 * DAY, dayAgo = Date.now() - DAY;
    const setTrend = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    setTrend("trendTotal", `${bugs.filter((b) => new Date(b.createdAt).getTime() >= weekAgo).length} new this week`);
    setTrend("trendOpen", `${bugs.filter((b) => new Date(b.createdAt).getTime() >= dayAgo).length} new today`);
    setTrend("trendCritical", s.criticalOpen ? "Needs attention" : "All clear");
    setTrend("trendOverdue", bugs.some(isOverdue) ? "Action required" : "Within SLA");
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
      return `<div class="board-col" data-status="${esc(status)}"><h4>${esc(status)}<span>${col.length}</span></h4>
        ${col.map((bug) => `<div class="bug-card" draggable="true" data-drag="${esc(bug.id)}">
          <small>${esc(bug.id)} · ${esc(bug.project)}</small>
          <strong>${esc(bug.title)}</strong>
          <small>${badge(bug)} ${esc(bug.priority)} · ${esc(bug.assignee)}</small>
          <div class="move">
            <button type="button" data-move="${esc(bug.id)}|-1" ${idx === 0 ? "disabled" : ""}>←</button>
            <button type="button" data-move="${esc(bug.id)}|1" ${idx === BM.STATUSES.length - 1 ? "disabled" : ""}>→</button>
          </div></div>`).join("") || '<p class="empty">Empty</p>'}
      </div>`;
    }).join("");
    document.querySelectorAll("[data-drag]").forEach((card) => {
      card.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", card.dataset.drag));
    });
    document.querySelectorAll(".board-col").forEach((colEl) => {
      colEl.addEventListener("dragover", (e) => e.preventDefault());
      colEl.addEventListener("drop", (e) => {
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        const bug = bugs.find((b) => b.id === id);
        if (!bug || bug.status === colEl.dataset.status) return;
        bugs = bugs.map((b) => (b.id === id ? BM.transition(b, colEl.dataset.status) : b));
        save(); renderAll(); toast(`${id} → ${colEl.dataset.status}`);
      });
    });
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
