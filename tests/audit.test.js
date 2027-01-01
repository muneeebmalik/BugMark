const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

test("no inline onclick handlers (CSP-safe)", () => {
  assert.ok(!read("index.html").includes("onclick="));
  assert.ok(!read("src/app.js").includes("onclick="));
});

test("CSP meta and skip link present", () => {
  const html = read("index.html");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /skip-link/);
  assert.match(html, /aria-modal="true"/);
});

test("extension is least-privilege", () => {
  const m = JSON.parse(read("extension/manifest.json"));
  assert.ok(!JSON.stringify(m).includes("<all_urls>"));
  assert.ok(m.optional_permissions.includes("webRequest"));
  assert.ok(!m.host_permissions);
  assert.ok(!m.content_scripts);
});

test("app.js is generated from modules and in sync", () => {
  const dir = path.join(root, "src/modules");
  const parts = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("");
  assert.ok(read("src/app.js").endsWith(parts.slice(-200)));
  assert.ok(fs.readdirSync(dir).length >= 5);
});

test("duplicate detection stems and uses synonyms", () => {
  const { similarity } = require("../src/bugmark.js");
  const a = { title: "Login crashes on submit", description: "" };
  const b = { title: "Signin crash when submitting", description: "" };
  assert.ok(similarity(a, b) >= 25, `similarity ${similarity(a, b)}`);
});

test("versions are in sync", () => {
  const pkg = JSON.parse(read("package.json")).version;
  assert.match(read("backend/app/main.py"), new RegExp(`version="${pkg}"`));
});

test("relational workspace/project ids + integrity", () => {
  const BM = require("../src/bugmark.js");
  const b = BM.createBug({ title: "x", project: "Android App" });
  assert.equal(b.workspace, "Mobile App");
  assert.equal(b.workspaceId, "mobile-app");
  assert.equal(b.projectId, "android-app");
  assert.deepEqual(BM.integrityErrors(b), []);
  assert.ok(BM.integrityErrors({ project: "Android App", workspace: "E-commerce" }).length);
});

test("business-hours SLA skips weekends", () => {
  const BM = require("../src/bugmark.js");
  // Fri 2027-01-01 16:00 -> Mon 2027-01-04 10:00 = 1h Fri + 1h Mon
  assert.equal(BM.businessHoursBetween("2027-01-01T16:00:00", new Date("2027-01-04T10:00:00")), 2);
  const bug = BM.createBug({ title: "x", severity: "Critical", createdAt: "2027-01-01T16:00:00" });
  assert.equal(BM.isOverdue(bug, new Date("2027-01-04T10:00:00")), true); // wall-clock 66h > 24
  assert.equal(BM.isOverdue(bug, new Date("2027-01-04T10:00:00"), { businessHours: true }), false);
});

test("guest honeypot, tracking, sample toggle, Urdu toggle present", () => {
  const html = read("index.html");
  for (const id of ["guestWebsite", "guestTracking", "sampleToggleBtn", "sampleClearBtn", "langBtn", "slaBusinessHours"])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!html.includes("AI insights"));
  assert.ok(!html.includes("Members</h2>"));
});
