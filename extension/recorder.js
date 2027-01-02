// recorder.js — BugMark video capture (up to 30s, WebM)
const statusEl = document.getElementById("status");
const preview = document.getElementById("preview");
let recorder = null;
let chunks = [];
let stream = null;

document.getElementById("start").addEventListener("click", async () => {
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch {
    statusEl.textContent = "Recording cancelled.";
    return;
  }
  chunks = [];
  recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = saveRecording;
  recorder.start();
  document.getElementById("stop").disabled = false;
  statusEl.textContent = "🔴 Recording… reproduce the bug now.";
  setTimeout(() => { if (recorder?.state === "recording") recorder.stop(); }, 30000);
  stream.getVideoTracks()[0].addEventListener("ended", () => {
    if (recorder?.state === "recording") recorder.stop();
  });
});

document.getElementById("stop").addEventListener("click", () => recorder?.stop());

function saveRecording() {
  stream?.getTracks().forEach((t) => t.stop());
  const blob = new Blob(chunks, { type: "video/webm" });
  const reader = new FileReader();
  reader.onload = async () => {
    preview.src = reader.result;
    preview.style.display = "block";
    document.getElementById("stop").disabled = true;
    // Base64 inflates the file by a third and extension storage is
    // about 10 MB total, shared with the screenshot and the offline
    // queue. An 8 MB video never fitted, it just failed quietly.
    const MAX_VIDEO_BYTES = 4_000_000;
    if (blob.size >= MAX_VIDEO_BYTES) {
      statusEl.textContent = "⚠️ Recording is too large to attach " +
        `(${(blob.size / 1_000_000).toFixed(1)} MB, limit 4 MB). ` +
        "It has not been saved. Record a shorter clip.";
      return;
    }
    try {
      await chrome.storage.local.set({ pendingVideo: {
        dataUrl: reader.result,
        sizeBytes: blob.size, recordedAt: new Date().toISOString(),
      }});
      statusEl.textContent = "✅ Saved. It will attach to your next bug report.";
    } catch {
      statusEl.textContent = "⚠️ Could not save the recording: extension " +
        "storage is full. Submit or discard older reports, then record again.";
    }
  };
  reader.readAsDataURL(blob);
}
