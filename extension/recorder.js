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
    // Keep the video with the next report; very large videos stay local-only.
    await chrome.storage.local.set({ pendingVideo: {
      dataUrl: blob.size < 8_000_000 ? reader.result : null,
      sizeBytes: blob.size, recordedAt: new Date().toISOString(),
    }});
    statusEl.textContent = blob.size < 8_000_000
      ? "✅ Saved. It will attach to your next bug report."
      : "✅ Recorded (large file — kept in this browser only).";
    document.getElementById("stop").disabled = true;
  };
  reader.readAsDataURL(blob);
}
