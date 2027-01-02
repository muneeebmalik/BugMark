// ============================================================
// annotate.js — BugMark
// Full annotation page logic.
// Handles: canvas drawing, blur, inline text, undo/redo,
//          form, network logs, bug submission.
// ============================================================

// ── DOM refs ──────────────────────────────────────────────────
const screenshotImg  = document.getElementById("screenshot-img");
const drawCanvas     = document.getElementById("draw-canvas");
const textLayer      = document.getElementById("text-layer");
const canvasContainer = document.getElementById("canvas-container");

const ctx = drawCanvas.getContext("2d");

// Form
const bugTitle    = document.getElementById("bug-title");
const bugDesc     = document.getElementById("bug-description");
const logBadge    = document.getElementById("log-badge");
const logsBox     = document.getElementById("logs-box");
const pageUrlText = document.getElementById("page-url-text");
const pageTimeText = document.getElementById("page-time-text");

// Buttons
const btnSubmit  = document.getElementById("btn-submit");
const btnDiscard = document.getElementById("btn-discard");
const btnUndo    = document.getElementById("btn-undo");
const btnRedo    = document.getElementById("btn-redo");
const btnClear   = document.getElementById("btn-clear");

// ── App State ─────────────────────────────────────────────────
const state = {
  tool:        "pen",
  penSize:     3,
  penColor:    "#EF4444",
  priority:    "medium",
  isDrawing:   false,
  blurring:    false,
  blurStart:   { x: 0, y: 0 },
  lastPos:     { x: 0, y: 0 },
  undoStack:   [],
  redoStack:   [],
  networkLogs: [],
  consoleLogs: [],
  sensitiveRects: [],
  element: null,
  shapeStart: null,
  shapeSnapshot: null,
  environment: null,
  pageUrl:     "",
  pageTitle:   "",
  imageWidth:  0,
  imageHeight: 0,
  textLabels:  [],  // { text, x, y, color }
};

// ── Load data passed from popup ───────────────────────────────
// popup.js stored the screenshot + metadata in chrome.storage.local
// under key "pendingBug". We read it here.
chrome.storage.local.get(["pendingBug"], function (result) {
  const data = result.pendingBug;
  if (!data) {
    document.body.innerHTML = `<div style="color:white;padding:40px;font-family:sans-serif;">No screenshot data found. Please capture from the extension.</div>`;
    return;
  }

  // Show screenshot
  screenshotImg.src = data.screenshot;

  // When the image loads, size the canvas to match
  screenshotImg.onload = function () {
    state.imageWidth  = screenshotImg.naturalWidth;
    state.imageHeight = screenshotImg.naturalHeight;

    // Canvas must match the NATURAL size of the image (not CSS size)
    // so that coordinates are 1:1 with pixels
    drawCanvas.width  = screenshotImg.naturalWidth;
    drawCanvas.height = screenshotImg.naturalHeight;

    saveState(); // save blank canvas as first undo point
  };

  // Show network logs
  state.networkLogs = data.networkLogs || [];
  state.consoleLogs = data.consoleLogs || [];
  state.sensitiveRects = data.sensitiveRects || [];
  state.element = data.element || null;
  if (state.element) { const d=document.getElementById("bug-description"); if(d && !d.value) d.value = `Element: ${state.element.selector}${state.element.text ? ` ("${state.element.text}")` : ""}`; }
  state.environment = data.environment || null;
  renderLogs(state.networkLogs);

  // Show page info
  state.pageUrl   = data.pageUrl   || "";
  state.pageTitle = data.pageTitle || "";
  pageUrlText.textContent  = state.pageUrl || "—";
  pageTimeText.textContent = new Date(data.timestamp).toLocaleString();
});

// ── Tool buttons ──────────────────────────────────────────────
document.querySelectorAll(".tool-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tool-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.tool = btn.dataset.tool;

    // Show/hide size & color sections based on tool
    const sizeSection  = document.getElementById("size-section");
    const colorSection = document.getElementById("color-section");

    if (state.tool === "pen" || state.tool === "text") {
      sizeSection.style.display  = state.tool === "pen" ? "flex" : "none";
      colorSection.style.display = "flex";
    } else {
      sizeSection.style.display  = "none";
      colorSection.style.display = "none";
    }

    // Update cursor
    drawCanvas.style.cursor = state.tool === "text" ? "text" : "crosshair";
  });
});

// ── Pen size buttons ──────────────────────────────────────────
document.querySelectorAll(".size-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".size-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.penSize = parseInt(btn.dataset.size);
  });
});

// ── Color buttons ─────────────────────────────────────────────
document.querySelectorAll(".color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.penColor = btn.dataset.color;
  });
});

// ── Priority buttons ──────────────────────────────────────────
document.querySelectorAll(".pri-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pri-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.priority = btn.dataset.p;
  });
});

// ── Undo / Redo / Clear ───────────────────────────────────────
function saveState() {
  state.undoStack.push(ctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height));
  state.redoStack = []; // clear redo whenever a new action happens
  // Keep stack from growing too large
  if (state.undoStack.length > 40) state.undoStack.shift();
}

function applyState(imageData) {
  ctx.putImageData(imageData, 0, 0);
}

btnUndo.addEventListener("click", undo);
btnRedo.addEventListener("click", redo);
btnClear.addEventListener("click", clearAll);

function undo() {
  if (state.undoStack.length <= 1) return;
  state.redoStack.push(state.undoStack.pop());
  applyState(state.undoStack[state.undoStack.length - 1]);
}

function redo() {
  if (state.redoStack.length === 0) return;
  const next = state.redoStack.pop();
  state.undoStack.push(next);
  applyState(next);
}

function clearAll() {
  if (!confirm("Clear all annotations?")) return;
  ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
  // Clear text labels
  textLayer.innerHTML = "";
  state.textLabels = [];
  saveState();
}

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.shiftKey && e.key === "z"))) { e.preventDefault(); redo(); }
});

// ── Canvas coordinate helper ──────────────────────────────────
// Converts mouse event position to canvas pixel position.
// This is KEY — without this, drawing is offset from the cursor.
function getCanvasPos(e) {
  const rect  = drawCanvas.getBoundingClientRect(); // CSS size & position
  const scaleX = drawCanvas.width  / rect.width;   // ratio of canvas px to CSS px
  const scaleY = drawCanvas.height / rect.height;

  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top)  * scaleY,
  };
}

// ── Drawing: Pen ──────────────────────────────────────────────
drawCanvas.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return; // only left click

  const pos = getCanvasPos(e);

  // TEXT TOOL — place an inline editable label
  if (state.tool === "text") {
    placeTextLabel(pos);
    return;
  }

  // BLUR TOOL — start recording drag region
  if (state.tool === "blur") {
    state.blurring   = true;
    state.blurStart  = pos;
    return;
  }

  // ARROW / BOX — drag to draw shape with live preview
  if (state.tool === "arrow" || state.tool === "box") {
    state.shapeStart = pos;
    state.shapeSnapshot = ctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height);
    return;
  }

  // PEN TOOL — start a stroke
  state.isDrawing = true;
  state.lastPos   = pos;

  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);
});

drawCanvas.addEventListener("mousemove", (e) => {
  const pos = getCanvasPos(e);

  if (state.shapeStart && (state.tool === "arrow" || state.tool === "box")) {
    ctx.putImageData(state.shapeSnapshot, 0, 0);
    drawShape(state.tool, state.shapeStart, pos);
  }

  if (state.isDrawing && state.tool === "pen") {
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = state.penColor;
    ctx.lineWidth   = state.penSize;
    ctx.lineCap     = "round";
    ctx.lineJoin    = "round";
    ctx.stroke();
    state.lastPos = pos;
  }
});

drawCanvas.addEventListener("mouseup", (e) => {
  const pos = getCanvasPos(e);

  if (state.isDrawing && state.tool === "pen") {
    state.isDrawing = false;
    saveState();
  }

  if (state.shapeStart && (state.tool === "arrow" || state.tool === "box")) {
    ctx.putImageData(state.shapeSnapshot, 0, 0);
    drawShape(state.tool, state.shapeStart, pos);
    state.shapeStart = null;
    state.shapeSnapshot = null;
    saveState();
  }

  if (state.blurring && state.tool === "blur") {
    state.blurring = false;
    const x = Math.min(state.blurStart.x, pos.x);
    const y = Math.min(state.blurStart.y, pos.y);
    const w = Math.abs(pos.x - state.blurStart.x);
    const h = Math.abs(pos.y - state.blurStart.y);
    if (w > 5 && h > 5) {
      applyPixelBlur(x, y, w, h);
      saveState();
    }
  }
});

// Stop drawing if mouse leaves canvas
drawCanvas.addEventListener("mouseleave", () => {
  if (state.isDrawing) {
    state.isDrawing = false;
    saveState();
  }
  state.blurring = false;
});

// ── Blur: pixelate a region ───────────────────────────────────
function applyPixelBlur(x, y, w, h) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const iw = Math.ceil(w),  ih = Math.ceil(h);

  // Grab pixels from the canvas (which has the drawing on it)
  // But we also need to grab from the SCREENSHOT. We do it by
  // drawing the screenshot region into a temp canvas first.
  const temp = document.createElement("canvas");
  temp.width  = iw;
  temp.height = ih;
  const tc = temp.getContext("2d");

  // Draw the screenshot region into temp
  tc.drawImage(screenshotImg, ix, iy, iw, ih, 0, 0, iw, ih);

  // Also draw what's on the draw canvas into temp (annotations on top)
  tc.drawImage(drawCanvas, ix, iy, iw, ih, 0, 0, iw, ih);

  const pixelSize = Math.max(8, Math.floor(Math.min(iw, ih) / 8));

  // Pixelate by drawing at tiny size then scaling back up
  tc.imageSmoothingEnabled = false;
  const smallW = Math.max(1, Math.round(iw / pixelSize));
  const smallH = Math.max(1, Math.round(ih / pixelSize));

  // Tiny temp for downscale
  const tiny = document.createElement("canvas");
  tiny.width  = smallW;
  tiny.height = smallH;
  tiny.getContext("2d").drawImage(temp, 0, 0, iw, ih, 0, 0, smallW, smallH);

  // Draw the tiny version back scaled up — creates pixelated blur
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, smallW, smallH, ix, iy, iw, ih);
  ctx.restore();
}

// ── Inline Text Placement ─────────────────────────────────────
// Places a real <input> directly on the canvas so user can type inline.
// Enter or clicking away stamps the text as a permanent label.
function placeTextLabel(pos) {
  // Don't allow two inputs at once
  const existing = canvasContainer.querySelector(".text-input-overlay");
  if (existing) { existing.focus(); return; }

  // Convert canvas coords → CSS coords for positioning
  const rect   = drawCanvas.getBoundingClientRect();
  const scaleX = rect.width  / drawCanvas.width;
  const scaleY = rect.height / drawCanvas.height;

  const cssX = pos.x * scaleX;
  const cssY = pos.y * scaleY;

  // Build the inline input element
  const input = document.createElement("input");
  input.type        = "text";
  input.className   = "text-input-overlay";
  input.style.left  = cssX + "px";
  input.style.top   = cssY + "px";
  input.style.color = state.penColor;
  input.placeholder = "Type & press Enter...";

  canvasContainer.appendChild(input);

  // Focus after a short delay so mousedown doesn't immediately blur it
  requestAnimationFrame(() => { input.focus(); });

  let committed = false; // guard: prevent double-commit from blur + Enter

  function commitText() {
    if (committed) return;
    committed = true;

    const text = input.value.trim();
    input.remove();
    if (!text) return;

    // Stamp a permanent label onto the text-layer div
    const label = document.createElement("div");
    label.className        = "text-label";
    label.textContent      = text;
    label.style.left       = cssX + "px";
    label.style.top        = cssY + "px";
    label.style.color      = state.penColor;
    label.style.textShadow = "0 1px 4px rgba(0,0,0,0.85)";
    label.style.fontSize   = "16px";
    label.style.fontWeight = "700";

    makeTextLabelDraggable(label);
    textLayer.appendChild(label);
    state.textLabels.push({ text, x: pos.x, y: pos.y, color: state.penColor });
  }

  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // prevent Ctrl+Z etc. while typing
    if (e.key === "Enter") { e.preventDefault(); commitText(); }
    if (e.key === "Escape") { committed = true; input.remove(); }
  });

  // Commit on blur (clicking away), but only after a small delay
  // to avoid committing immediately if focus briefly leaves on append
  input.addEventListener("blur", () => {
    setTimeout(commitText, 100);
  });
}

// Allow dragging text labels around
function makeTextLabelDraggable(el) {
  let ox = 0, oy = 0, isDragging = false;

  el.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    isDragging = true;
    ox = e.clientX - el.getBoundingClientRect().left;
    oy = e.clientY - el.getBoundingClientRect().top;
  });

  document.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const parent = el.parentElement.getBoundingClientRect();
    el.style.left = (e.clientX - parent.left - ox) + "px";
    el.style.top  = (e.clientY - parent.top  - oy) + "px";
  });

  document.addEventListener("mouseup", () => { isDragging = false; });
}

// ── Network Logs Rendering ────────────────────────────────────
function renderLogs(logs) {
  logBadge.textContent = logs.length;

  if (logs.length === 0) {
    logsBox.innerHTML = `<span class="logs-empty">No requests captured yet.</span>`;
    return;
  }

  const rows = logs.slice(-15).reverse().map(log => {
    let cls = "ok";
    if (log.statusCode >= 400 && log.statusCode < 500) cls = "warn";
    if (log.statusCode >= 500) cls = "err";

    let path = log.url;
    try { path = new URL(log.url).pathname; } catch {}

    const esc = (v) => String(v ?? "").replace(/[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;",
                '"': "&quot;", "'": "&#39;" }[c]));
    return `
      <div class="log-row">
        <span class="log-code ${cls}">${esc(log.statusCode)}</span>
        <span class="log-method">${esc(log.method)}</span>
        <span class="log-path" title="${esc(log.url)}">${esc(path)}</span>
      </div>
    `;
  }).join("");

  logsBox.innerHTML = rows;
}

// ── Generate Bug ID ───────────────────────────────────────────
function generateBugId() {
  const now   = new Date();
  const mm    = String(now.getMonth() + 1).padStart(2, "0");
  const dd    = String(now.getDate()).padStart(2, "0");
  const rand  = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `BUG-${mm}${dd}-${rand}`;
}

// ── Flatten canvas + screenshot into single image for saving ──
// We merge: screenshot + draw-canvas + text-layer into one PNG
function getFlattenedImage() {
  const flat    = document.createElement("canvas");
  flat.width    = drawCanvas.width;
  flat.height   = drawCanvas.height;
  const flatCtx = flat.getContext("2d");

  // 1. Draw the screenshot
  flatCtx.drawImage(screenshotImg, 0, 0, flat.width, flat.height);

  // 2. Draw all pen/blur strokes from canvas
  flatCtx.drawImage(drawCanvas, 0, 0);

  // 3. Draw text labels
  // We read their CSS positions and scale back to canvas coordinates
  const rect   = drawCanvas.getBoundingClientRect();
  const scaleX = drawCanvas.width  / rect.width;
  const scaleY = drawCanvas.height / rect.height;

  textLayer.querySelectorAll(".text-label").forEach(label => {
    const lx   = parseFloat(label.style.left) * scaleX;
    const ly   = parseFloat(label.style.top)  * scaleY;
    const text = label.textContent;
    const color = label.style.color;

    flatCtx.font      = `bold ${16 * scaleX}px Inter, sans-serif`;
    flatCtx.fillStyle = color;
    flatCtx.shadowColor   = "rgba(0,0,0,0.8)";
    flatCtx.shadowBlur    = 4;
    flatCtx.fillText(text, lx, ly + 16 * scaleY);
    flatCtx.shadowBlur = 0;
  });

  return flat.toDataURL("image/jpeg", 0.85);
}

// ── Submit bug ────────────────────────────────────────────────
// The report is built complete first (video and picked element
// included), then delivered, queued, or reported as failed. It used
// to be sent to the API first and have the video/element attached to
// the local copy afterwards, so the dashboard never saw them; and a
// fresh install with no saved apiUrl neither sent nor queued the
// report, then showed "Bug Captured!" anyway.
// No public BugMark backend exists, so the API URL starts empty.
// Defaulting to localhost made a fresh install's first report fail
// against a server the user never set up. With no URL the report is
// queued and the success page tells the user what to set.
const DEFAULT_API_URL = "";
const redact = globalThis.BugMarkPrivacy.redact;
let cachedVideoDataUrl = null; // survives pendingVideo being cleared for quota

function setSubmitStatus(message) {
  const el = document.getElementById("submit-status");
  if (el) el.textContent = message;
}

async function saveLightHistory(entry) {
  // Recent-reports history only needs id/title/priority. Keeping a
  // second full copy of the screenshot and video here is what blew
  // the storage quota.
  const { bugReports = [] } = await chrome.storage.local.get(["bugReports"]);
  const light = bugReports
    .map(({ screenshot, videoDataUrl, networkLogs, consoleLogs, ...rest }) => rest)
    .slice(0, 19);
  await chrome.storage.local.set({ bugReports: [entry, ...light] });
}

async function queueReport(report) {
  // One queued copy. If it does not fit, drop media step by step and
  // say what was dropped instead of pretending everything saved.
  const { reportQueue = [] } = await chrome.storage.local.get(["reportQueue"]);
  const attempts = [
    { report, dropped: "" },
    { report: { ...report, videoDataUrl: null }, dropped: "video" },
    { report: { ...report, videoDataUrl: null, screenshot: null },
      dropped: "video and screenshot" },
  ];
  for (const attempt of attempts) {
    if (attempt.dropped === "video" && !report.videoDataUrl) continue;
    try {
      await chrome.storage.local.set(
        { reportQueue: [...reportQueue, attempt.report] });
      return attempt.dropped;
    } catch { /* quota: try the next, smaller copy */ }
  }
  return null; // could not queue at all
}

btnSubmit.addEventListener("click", async () => {
  if (!bugTitle.value.trim()) {
    bugTitle.focus();
    bugTitle.style.borderColor = "#EF4444";
    setTimeout(() => bugTitle.style.borderColor = "", 2000);
    return;
  }
  btnSubmit.disabled = true;
  setSubmitStatus("Submitting...");

  try {
    const bugId = generateBugId();
    const { pendingVideo } = await chrome.storage.local.get(["pendingVideo"]);
    if (pendingVideo?.dataUrl) cachedVideoDataUrl = pendingVideo.dataUrl;

    const bugReport = {
      id:              bugId,
      title:           redact(bugTitle.value.trim()),
      description:     redact(bugDesc.value.trim()),
      priority:        state.priority,
      pageUrl:         redact(state.pageUrl),
      pageTitle:       redact(state.pageTitle),
      screenshot:      getFlattenedImage(),
      networkLogs:     state.networkLogs,
      consoleLogs:     state.consoleLogs,
      environment:     state.environment,
      element:         state.element
        ? { ...state.element, text: redact(state.element.text || "") } : null,
      videoDataUrl:    cachedVideoDataUrl,
      timestamp:       new Date().toISOString(),
    };

    const stored = await chrome.storage.local.get(["apiUrl", "apiToken"]);
    const apiUrl = stored.apiUrl || DEFAULT_API_URL;
    const apiToken = stored.apiToken || "";

    let delivered = false;
    try {
      if (!apiUrl) throw new Error("no API URL set");
      const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/bugs`, {
        method: "POST",
        headers: { "Content-Type": "application/json",
                   ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}) },
        body: JSON.stringify(bugReport),
        signal: AbortSignal.timeout(20000),
      });
      delivered = res.ok;
    } catch { delivered = false; }

    let status;
    if (delivered) {
      status = "delivered";
    } else {
      // Free the pending copies first: the report is in memory here,
      // and keeping pendingBug + pendingVideo + a queued copy of the
      // same media is three copies against a 10 MB quota.
      await chrome.storage.local.remove(["pendingVideo", "pendingBug"])
        .catch(() => {});
      const dropped = await queueReport(bugReport);
      if (dropped === null) {
        setSubmitStatus("Could not save this report: extension storage " +
          "is full and the report could not be delivered. Keep this tab " +
          "open, free up space or check the API URL in the popup, then " +
          "submit again.");
        btnSubmit.disabled = false;
        return;
      }
      status = dropped ? `queued-without-${dropped.replace(/ /g, "-")}`
        : apiUrl ? "queued" : "queued-no-api";
    }

    try {
      await saveLightHistory({ id: bugId, title: bugReport.title,
        priority: bugReport.priority, timestamp: bugReport.timestamp,
        deliveryStatus: status });
    } catch { /* history is a nicety; the report itself is safe */ }
    await chrome.storage.local.remove(["pendingVideo", "pendingBug"])
      .catch(() => {});
    window.location.href = chrome.runtime.getURL(
      `success.html?id=${bugId}&status=${status}`);
  } catch (err) {
    console.error("BugMark submit failed", err);
    setSubmitStatus("Something went wrong while submitting. Your " +
      "screenshot and notes are still on this page. Try again.");
    btnSubmit.disabled = false;
  }
});

// ── Discard ───────────────────────────────────────────────────
btnDiscard.addEventListener("click", () => {
  if (confirm("Discard this bug report?")) {
    chrome.storage.local.remove("pendingBug", () => window.close());
  }
});

// ── Arrow / box shapes ────────────────────────────────────────
function drawShape(tool, from, to) {
  ctx.strokeStyle = state.penColor;
  ctx.lineWidth = Math.max(3, state.penSize);
  ctx.lineCap = "round";
  if (tool === "box") {
    ctx.strokeRect(Math.min(from.x, to.x), Math.min(from.y, to.y),
      Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    return;
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = 18;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 6), to.y - head * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 6), to.y - head * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

// ── Auto-blur sensitive text found on the page ────────────────
document.getElementById("btn-autoblur")?.addEventListener("click", () => {
  if (!state.sensitiveRects.length) {
    alert("No emails or numbers detected on this page.");
    return;
  }
  const scaleX = drawCanvas.width / screenshotImg.clientWidth || 1;
  const scaleY = drawCanvas.height / screenshotImg.clientHeight || 1;
  // Rects are in page CSS pixels; screenshot may be cropped, so this is
  // best-effort for full-tab captures.
  const dpr = window.devicePixelRatio || 1;
  for (const r of state.sensitiveRects) {
    applyPixelBlur(r.x * dpr, r.y * dpr, r.width * dpr, r.height * dpr);
  }
  saveState();
  alert(`Blurred ${state.sensitiveRects.length} sensitive item(s). Check the screenshot before submitting.`);
});
