const test = require("node:test");
const assert = require("node:assert/strict");
const { createBug, urgencyScore, isOverdue, similarity, findDuplicates,
  filterBugs, stats, transition } = require("../src/bugmark.js");

const NOW = new Date("2027-01-01T12:00:00Z");
const bugs = [
  createBug({ id: "BUG-1", title: "Login page crashes on submit", severity: "Critical",
    priority: "P0", project: "Web App", assignee: "Ali", createdAt: "2026-12-30T12:00:00Z" }, NOW),
  createBug({ id: "BUG-2", title: "Button alignment off on mobile", severity: "Low",
    priority: "P3", project: "Web App", assignee: "Sara", createdAt: "2027-01-01T10:00:00Z" }, NOW),
  createBug({ id: "BUG-3", title: "Login crashes when submitting form", severity: "High",
    priority: "P1", project: "API", assignee: "Ali", status: "Resolved",
    createdAt: "2026-12-28T12:00:00Z", resolvedAt: "2026-12-29T12:00:00Z" }, NOW),
];

test("createBug defaults and validation", () => {
  const bug = createBug({ title: "X", severity: "Banana" }, NOW);
  assert.equal(bug.severity, "Medium");
  assert.equal(bug.status, "Open");
  assert.match(bug.id, /^BUG-/);
});

test("overdue by SLA", () => {
  assert.equal(isOverdue(bugs[0], NOW), true); // Critical, 48h > 24h SLA
  assert.equal(isOverdue(bugs[1], NOW), false);
  assert.equal(isOverdue(bugs[2], NOW), false); // resolved
});

test("urgency ranks critical overdue highest", () => {
  assert.ok(urgencyScore(bugs[0], NOW) > urgencyScore(bugs[1], NOW));
  assert.equal(urgencyScore(bugs[2], NOW), 0);
});

test("duplicate detection finds similar login bugs", () => {
  const dupes = findDuplicates(bugs[0], bugs);
  assert.ok(dupes.some((d) => d.bug.id === "BUG-3"));
  assert.ok(similarity(bugs[0], bugs[2]) > similarity(bugs[0], bugs[1]));
});

test("filter and sort", () => {
  assert.equal(filterBugs(bugs, { project: "Web App" }, NOW).length, 2);
  assert.equal(filterBugs(bugs, { query: "login" }, NOW).length, 2);
  assert.equal(filterBugs(bugs, { status: "Resolved" }, NOW).length, 1);
  assert.equal(filterBugs(bugs, {}, NOW)[0].id, "BUG-1");
});

test("stats aggregate correctly", () => {
  const s = stats(bugs, NOW);
  assert.equal(s.total, 3);
  assert.equal(s.open, 2);
  assert.equal(s.overdue, 1);
  assert.equal(s.criticalOpen, 1);
  assert.equal(s.avgResolutionHours, 24);
  assert.equal(s.byProject["Web App"], 2);
});

test("transition sets and clears resolvedAt", () => {
  const resolved = transition(bugs[0], "Resolved", NOW);
  assert.equal(resolved.resolvedAt, NOW.toISOString());
  const reopened = transition(resolved, "Open", NOW);
  assert.equal(reopened.resolvedAt, null);
  assert.throws(() => transition(bugs[0], "Banana", NOW));
});

test("smart triage: severity, hints, tags", () => {
  const { autoTags, suggestSeverity, rootCauseHints } = require("../src/bugmark.js");
  const bug = { title: "Payment checkout crashes", description: "", pageUrl: "https://shop.pk/checkout",
    networkLogs: [{ statusCode: 500 }, { statusCode: 502 }],
    consoleLogs: [{ message: "x is undefined" }] };
  assert.equal(suggestSeverity(bug), "Critical");
  assert.ok(autoTags(bug).includes("payment"));
  assert.ok(rootCauseHints(bug).length >= 2);
});

test("generated bug ids are unique", () => {
  const ids = new Set(Array.from({ length: 50 }, () => createBug({ title: "x" }, NOW).id));
  assert.equal(ids.size, 50);
});
