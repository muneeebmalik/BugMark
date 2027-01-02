"use strict";
/* BugMark engine: bug tracking + project management logic.
   Pure functions shared by browser UI and Node tests.
   @typedef {Object} Bug
   @property {string} id @property {string} title @property {string} description
   @property {string} project @property {string} projectId
   @property {string} workspace @property {string} workspaceId
   @property {string} severity @property {string} priority @property {string} status
   @property {string} assignee @property {string} reporter
   @property {string} createdAt @property {string} updatedAt
   @property {?string} resolvedAt @property {?string} dueDate
   @property {boolean} [sample] @property {string[]} tags @property {Object[]} comments
   @typedef {{businessHours?: boolean, workStart?: number, workEnd?: number}} SlaOptions
*/

const STATUSES = ["Inbox", "Open", "In Progress", "In Review", "Resolved", "Closed"];
const SEVERITIES = ["Critical", "High", "Medium", "Low"];
const PRIORITIES = ["P0", "P1", "P2", "P3"];
const SLA_HOURS = { Critical: 24, High: 72, Medium: 168, Low: 336 };
const SEVERITY_WEIGHT = { Critical: 40, High: 30, Medium: 18, Low: 8 };
const PRIORITY_WEIGHT = { P0: 35, P1: 25, P2: 15, P3: 5 };
/** Canonical workspace -> projects registry (relational integrity source).
 *  Custom workspaces/projects are allowed; known projects must belong to
 *  their canonical workspace. Mirrored in backend/app/engine.py. */
const WORKSPACE_PROJECTS = {
  "Mobile App": ["Android App", "iOS App", "Push Service", "Offline Sync", "App Analytics"],
  "Web Platform": ["Customer Portal", "Admin Dashboard", "Landing Pages", "SEO Tools", "Web Analytics", "Web App", "Website"],
  "API & Backend": ["Auth Service", "Payments API", "Search Service", "Notifications", "File Storage", "API"],
  "Design System": ["UI Components", "Icons Library", "Brand Kit", "Design Tokens", "Prototypes"],
  "E-commerce": ["Storefront", "Cart & Checkout", "Orders", "Inventory", "Seller Center", "Guest reports"],
  "Default": ["General"],
};
/** @param {string} name @returns {string} stable slug id */
function slugId(name) {
  return String(name || "general").toLowerCase().replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "general";
}
/** Workspace that canonically owns a project, or null for custom projects.
 *  @param {string} project @returns {?string} */
function workspaceForProject(project) {
  for (const [ws, projects] of Object.entries(WORKSPACE_PROJECTS))
    if (projects.includes(project)) return ws;
  return null;
}
/** Referential-integrity check: known project in wrong workspace = invalid.
 *  @param {{workspace?:string, project?:string}} bug @returns {string[]} errors */
function integrityErrors(bug) {
  const errors = [];
  const owner = workspaceForProject(bug.project);
  if (owner && bug.workspace && bug.workspace !== "Default" && bug.workspace !== owner)
    errors.push(`Project "${bug.project}" belongs to workspace "${owner}", not "${bug.workspace}"`);
  if (bug.workspaceId && bug.workspaceId !== slugId(bug.workspace || "Default"))
    errors.push("workspaceId does not match workspace");
  if (bug.projectId && bug.projectId !== slugId(bug.project || "General"))
    errors.push("projectId does not match project");
  return errors;
}

let counter = 1000;
function newBugId(now = new Date()) {
  // Time + counter + randomness: unique across reloads/users, unlike a plain
  // in-memory counter that reissues BUG-1001 after every refresh.
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BUG-${now.getTime().toString(36).toUpperCase()}${counter.toString(36).toUpperCase()}${rand}`;
}
/** @param {Partial<Bug>} input @param {Date} [now] @returns {Bug} */
function createBug(input = {}, now = new Date()) {
  const project = input.project || "General";
  const workspace = input.workspace && input.workspace !== "Default"
    ? input.workspace : (workspaceForProject(project) || input.workspace || "Default");
  return {
    id: input.id || newBugId(now),
    title: (input.title || "Untitled bug").trim(),
    description: input.description || "",
    steps: input.steps || "",
    project, projectId: slugId(project),
    workspace, workspaceId: slugId(workspace),
    sample: Boolean(input.sample),
    version: Number(input.version) || 1,
    reporter: input.reporter || "Muneeb Asif",
    assignee: input.assignee || "Unassigned",
    severity: SEVERITIES.includes(input.severity) ? input.severity : "Medium",
    priority: PRIORITIES.includes(input.priority) ? input.priority : "P2",
    status: STATUSES.includes(input.status) ? input.status : "Open",
    tags: Array.isArray(input.tags) ? input.tags.map(String).slice(0, 20) : [],
    comments: Array.isArray(input.comments) ? input.comments : [],
    createdAt: input.createdAt || now.toISOString(),
    updatedAt: input.updatedAt || now.toISOString(),
    resolvedAt: input.resolvedAt || null,
    dueDate: input.dueDate || null,
    pageUrl: input.pageUrl || "",
    screenshot: input.screenshot || null,
    networkLogs: Array.isArray(input.networkLogs) ? input.networkLogs.slice(0, 100) : [],
    consoleLogs: Array.isArray(input.consoleLogs) ? input.consoleLogs.slice(0, 100) : [],
    environment: input.environment || null,
  };
}

function isOpen(bug) {
  return !["Resolved", "Closed"].includes(bug.status);
}

function ageHours(bug, now = new Date()) {
  return Math.max(0, (now - new Date(bug.createdAt)) / 36e5);
}
/** Hours between two dates counting Mon-Fri work hours only (default 9-17).
 *  @param {Date|string} from @param {Date} [to] @param {SlaOptions} [opts] @returns {number} */
function businessHoursBetween(from, to = new Date(), opts = {}) {
  const start = new Date(from); const end = new Date(to);
  if (!(end > start)) return 0;
  const workStart = opts.workStart ?? 9, workEnd = opts.workEnd ?? 17;
  let hours = 0; const cursor = new Date(start);
  while (cursor < end) {
    const dayEnd = new Date(cursor); dayEnd.setHours(workEnd, 0, 0, 0);
    const segEnd = end < dayEnd ? end : dayEnd;
    if (cursor.getDay() >= 1 && cursor.getDay() <= 5) {
      const segStart = new Date(cursor);
      if (segStart.getHours() < workStart) segStart.setHours(workStart, 0, 0, 0);
      if (segEnd > segStart) hours += (segEnd - segStart) / 36e5;
    }
    cursor.setDate(cursor.getDate() + 1); cursor.setHours(0, 0, 0, 0);
  }
  return Math.round(hours * 100) / 100;
}
/** @param {Bug} bug @param {Date} [now] @param {SlaOptions} [opts] */
function slaAgeHours(bug, now = new Date(), opts = {}) {
  return opts.businessHours ? businessHoursBetween(bug.createdAt, now, opts) : ageHours(bug, now);
}
function isOverdue(bug, now = new Date(), opts = {}) {
  return isOpen(bug) && slaAgeHours(bug, now, opts) > SLA_HOURS[bug.severity];
}

/** Urgency score 0-100: severity + priority + age/SLA pressure. */
function urgencyScore(bug, now = new Date(), opts = {}) {
  if (!isOpen(bug)) return 0;
  const slaRatio = Math.min(1.5, slaAgeHours(bug, now, opts) / SLA_HOURS[bug.severity]);
  const score = SEVERITY_WEIGHT[bug.severity] + PRIORITY_WEIGHT[bug.priority] + slaRatio * 25;
  return Math.min(100, Math.round(score));
}

const STOP_WORDS = new Set(["the","and","for","with","when","after","before","this","that","from","into","not","are","was","has","have","bug","issue"]);
const SYNONYMS = { crashes:"crash", crashing:"crash", fails:"fail", failing:"fail", failure:"fail", error:"fail", signin:"login", signup:"register", slow:"performance", lag:"performance", timeout:"performance" };
function stem(w) { for (const suf of ["ing","edly","ed","es","s"]) if (w.length > 4 && w.endsWith(suf)) return w.slice(0, -suf.length); return w; }
function tokenize(text = "") {
  return new Set(String(text).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    .map((w) => SYNONYMS[w] || stem(w)));
}
const CONFIG = { slaHours: SLA_HOURS, duplicateThreshold: 25, severityWeight: SEVERITY_WEIGHT, priorityWeight: PRIORITY_WEIGHT };

/** Jaccard similarity between two bug titles/descriptions (0-100). */
function similarity(a, b) {
  const ta = tokenize(`${a.title} ${a.title} ${a.description || ""}`);
  const tb = tokenize(`${b.title} ${b.title} ${b.description || ""}`);
  if (!ta.size || !tb.size) return 0;
  const intersection = [...ta].filter((w) => tb.has(w)).length;
  const union = new Set([...ta, ...tb]).size;
  return Math.round((intersection / union) * 100);
}

function findDuplicates(candidate, bugs, threshold = 25) {
  return bugs
    .filter((bug) => bug.id !== candidate.id)
    .map((bug) => ({ bug, score: similarity(candidate, bug) }))
    .filter((entry) => entry.score >= threshold)
    .sort((a, b) => b.score - a.score);
}

function filterBugs(bugs, { query = "", status = "", severity = "", project = "",
  assignee = "", sort = "urgency" } = {}, now = new Date()) {
  const q = query.toLowerCase();
  const result = bugs.filter((bug) =>
    (!q || `${bug.id} ${bug.title} ${bug.description} ${bug.tags.join(" ")}`.toLowerCase().includes(q)) &&
    (!status || bug.status === status) &&
    (!severity || bug.severity === severity) &&
    (!project || bug.project === project) &&
    (!assignee || bug.assignee === assignee));
  // Score each bug once instead of inside every sort comparison,
  // urgency in particular walks business hours each time it runs.
  const keyOf = {
    urgency: (bug) => -urgencyScore(bug, now),
    newest: (bug) => -new Date(bug.createdAt),
    oldest: (bug) => new Date(bug.createdAt).getTime(),
    severity: (bug) => SEVERITIES.indexOf(bug.severity),
  }[sort] || ((bug) => -urgencyScore(bug, now));
  return result
    .map((bug) => ({ bug, key: keyOf(bug) }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.bug);
}

function stats(bugs, now = new Date()) {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  const byProject = {};
  const byAssignee = {};
  let overdue = 0;
  let open = 0;
  let criticalOpen = 0;
  const resolvedHours = [];
  for (const bug of bugs) {
    byStatus[bug.status] = (byStatus[bug.status] || 0) + 1;
    bySeverity[bug.severity] = (bySeverity[bug.severity] || 0) + 1;
    byProject[bug.project] = (byProject[bug.project] || 0) + 1;
    if (isOpen(bug)) {
      open += 1;
      byAssignee[bug.assignee] = (byAssignee[bug.assignee] || 0) + 1;
      if (bug.severity === "Critical") criticalOpen += 1;
    }
    if (isOverdue(bug, now)) overdue += 1;
    if (bug.resolvedAt) resolvedHours.push((new Date(bug.resolvedAt) - new Date(bug.createdAt)) / 36e5);
  }
  return {
    total: bugs.length,
    open,
    resolved: bugs.length - open,
    overdue,
    criticalOpen,
    resolutionRate: bugs.length ? Math.round(((bugs.length - open) / bugs.length) * 100) : 0,
    avgResolutionHours: resolvedHours.length
      ? Math.round(resolvedHours.reduce((a, b) => a + b, 0) / resolvedHours.length) : null,
    byStatus, bySeverity, byProject, byAssignee,
  };
}

function transition(bug, status, now = new Date()) {
  if (!STATUSES.includes(status)) throw new Error(`Invalid status: ${status}`);
  const updated = { ...bug, status, updatedAt: now.toISOString() };
  if (["Resolved", "Closed"].includes(status) && !bug.resolvedAt) {
    updated.resolvedAt = now.toISOString();
  }
  if (isOpen(updated)) updated.resolvedAt = null;
  return updated;
}

const TAG_RULES = [
  ["login", /login|sign.?in|password|auth/i], ["payment", /payment|checkout|billing|card/i],
  ["mobile", /mobile|android|ios|responsive/i], ["api", /api|endpoint|500|server/i],
  ["ui", /button|layout|overlap|alignment|css/i], ["upload", /upload|file|image/i],
  ["search", /search|filter/i], ["email", /email|mail|notification/i],
  ["crash", /crash|white screen|freeze/i], ["performance", /slow|timeout|lag/i],
];
function autoTags(bug) {
  const text = `${bug.title} ${bug.description || ""} ${bug.pageUrl || ""}`;
  return TAG_RULES.filter(([, re]) => re.test(text)).map(([tag]) => tag);
}

function suggestSeverity(bug) {
  const logs = bug.networkLogs || [];
  const serverErrors = logs.filter((l) => l.statusCode >= 500).length;
  const text = `${bug.title} ${bug.description || ""} ${bug.pageUrl || ""}`.toLowerCase();
  if (serverErrors >= 2 || /payment|checkout|data loss|security|crash/.test(text)) return "Critical";
  if (serverErrors === 1 || (bug.consoleLogs || []).length >= 3 || /login|upload|broken/.test(text)) return "High";
  if (/typo|alignment|color|spacing/.test(text)) return "Low";
  return "Medium";
}

function rootCauseHints(bug) {
  const hints = [];
  const logs = bug.networkLogs || [];
  const byStatus = {};
  logs.forEach((l) => { byStatus[l.statusCode] = (byStatus[l.statusCode] || 0) + 1; });
  if (byStatus[500] || byStatus[502] || byStatus[503])
    hints.push("Server errors (5xx) in network logs — likely a backend issue, check API logs first.");
  if (byStatus[404]) hints.push("404 responses — a route or asset is missing or the URL changed.");
  if (byStatus[401] || byStatus[403])
    hints.push("401/403 responses — authentication or permission problem, token may have expired.");
  if ((bug.consoleLogs || []).some((c) => /undefined|null/.test(c.message)))
    hints.push("Console shows undefined/null errors — a value the code expected was missing.");
  if (!hints.length && logs.length && logs.every((l) => l.statusCode < 400))
    hints.push("All network requests succeeded — the bug is probably in frontend logic or UI.");
  return hints;
}

function suggestAssignee(bug, bugs) {
  const tags = autoTags(bug);
  const scores = {};
  for (const other of bugs) {
    if (other.id === bug.id || other.assignee === "Unassigned") continue;
    scores[other.assignee] = scores[other.assignee] || { score: 0, open: 0 };
    if (isOpen(other)) scores[other.assignee].open += 1;
    const shared = (other.tags || []).filter((t) => tags.includes(t)).length;
    if (!isOpen(other)) scores[other.assignee].score += shared * 2;
  }
  const ranked = Object.entries(scores)
    .map(([name, v]) => ({ name, score: v.score - v.open }))
    .sort((a, b) => b.score - a.score);
  return ranked.length && ranked[0].score > 0 ? ranked[0].name : null;
}

const api = { CONFIG, WORKSPACE_PROJECTS, slugId, workspaceForProject, integrityErrors, businessHoursBetween, slaAgeHours, newBugId, STATUSES, SEVERITIES, PRIORITIES, SLA_HOURS, createBug, isOpen, ageHours,
  isOverdue, urgencyScore, similarity, findDuplicates, filterBugs, stats, transition, autoTags, suggestSeverity, rootCauseHints, suggestAssignee };
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.BugMark = api;
