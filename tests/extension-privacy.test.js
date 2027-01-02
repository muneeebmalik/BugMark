const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { redact, safeElementText } = require("../extension/privacy.js");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

test("redact removes the actual token, not just the word Bearer", () => {
  const cases = [
    ["Authorization: Bearer abc123secret", "abc123secret"],
    ["Authorization: Basic dXNlcjpwYXNz", "dXNlcjpwYXNz"],
    ["https://alice:hunter2@example.com/cb?code=oauthcode123", "hunter2"],
    ["https://alice:hunter2@example.com/cb?code=oauthcode123", "oauthcode123"],
    ['{"password": "hunter2", "token": "abc123"}', "hunter2"],
    ['{"password": "hunter2", "token": "abc123"}', "abc123"],
    ["Cookie: session=abc123; theme=dark", "abc123"],
    ["api_key: abc123secret", "abc123secret"],
    ["password=hunter2&user=alice", "hunter2"],
  ];
  for (const [text, secret] of cases)
    assert.ok(!redact(text).includes(secret), text);
  assert.equal(redact("token count is 3, code=500"),
    "token count is 3, code=500");
});

test("picker never reads a form value", () => {
  assert.equal(safeElementText(
    { tagName: "INPUT", type: "password", value: "hunter2", innerText: "" }),
    "[password field]");
  assert.equal(safeElementText(
    { tagName: "TEXTAREA", value: "dear diary", innerText: "" }),
    "[textarea field]");
  assert.equal(safeElementText({ tagName: "BUTTON", innerText: "Pay now" }),
    "Pay now");
  assert.ok(!read("extension/content.js").includes("el.value"));
});

test("console hook redacts and posts to its own origin only", () => {
  const hook = read("extension/page-hook.js");
  assert.ok(!hook.includes('postMessage({ __bugmark: true, level, message,\n        timestamp: new Date().toISOString() }, "*")'));
  assert.match(hook, /location\.origin\)/);
  assert.match(hook, /BugMarkPrivacy\.redact/);
  const content = read("extension/content.js");
  assert.match(content, /event\.origin !== location\.origin/);
});

test("fresh install defaults are persisted, not just displayed", () => {
  const popup = read("extension/popup.js");
  assert.match(popup, /chrome\.storage\.local\.set\(missing\)/);
  const annotate = read("extension/annotate.js");
  assert.match(annotate, /stored\.apiUrl \|\| DEFAULT_API_URL/);
  assert.match(read("extension/background.js"),
    /stored\.apiUrl \|\| DEFAULT_API_URL/);
});

test("no localhost API default on a fresh install", () => {
  for (const f of ["extension/popup.js", "extension/background.js",
                   "extension/annotate.js"])
    assert.ok(!read(f).includes("localhost:8000"), f);
  assert.match(read("extension/annotate.js"), /DEFAULT_API_URL = ""/);
  assert.match(read("extension/background.js"), /DEFAULT_API_URL = ""/);
  // Queued reports wait for an API URL instead of burning retries.
  assert.match(read("extension/background.js"),
    /if \(!apiUrl \|\| !reportQueue\.length\) return 0;/);
  assert.match(read("extension/success.js"), /queued-no-api/);
  assert.match(read("extension/popup.js"), /No API URL set yet/);
});

test("video and element are in the report before it is sent", () => {
  const annotate = read("extension/annotate.js");
  const built = annotate.indexOf("videoDataUrl:");
  const sent = annotate.indexOf('fetch(`${apiUrl.replace');
  assert.ok(built > -1 && sent > built);
  assert.match(annotate, /element:\s+state\.element/);
});

test("storage failure is reported, not dressed up as success", () => {
  const annotate = read("extension/annotate.js");
  assert.match(annotate, /Could not save this report/);
  assert.match(annotate, /queueReport/);
  // History keeps no second copy of the media.
  assert.match(annotate, /saveLightHistory/);
  const success = read("extension/success.js");
  assert.match(success, /queued-without-video/);
  assert.match(success, /Capture did not happen/);
  const recorder = read("extension/recorder.js");
  assert.match(recorder, /MAX_VIDEO_BYTES = 4_000_000/);
  assert.match(recorder, /has not been saved/);
});

test("privacy helper is wired into every extension context", () => {
  const manifest = JSON.parse(read("extension/manifest.json"));
  assert.ok(manifest.web_accessible_resources[0].resources
    .includes("privacy.js"));
  assert.match(read("extension/background.js"), /importScripts\("privacy\.js"\)/);
  assert.match(read("extension/annotate.html"), /privacy\.js/);
  assert.match(read("extension/background.js"),
    /files: \["privacy\.js", "content\.js"\]/);
});
