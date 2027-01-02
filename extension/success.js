// success.js — BugMark
// Shows what actually happened to the report. This page used to say
// "Bug Captured!" even when the report had not been sent, queued or
// saved anywhere, and even on the restricted-page error path.

const params = new URLSearchParams(window.location.search);
const bugId = params.get("id") || "—";
const status = params.get("status") || "";
const error = params.get("error") || "";

document.getElementById("bug-id-value").textContent = bugId;

const heading = document.getElementById("status-heading");
const message = document.getElementById("status-message");
const icon = document.getElementById("status-icon");

const STATES = {
  delivered: ["Bug sent to the dashboard",
    "Your report, screenshot and logs are in the dashboard inbox."],
  "queued-no-api": ["Saved, one setup step left",
    "No API URL is set yet, so this report is queued in your browser. " +
    "Open the BugMark popup, add your backend address, and it will " +
    "send automatically."],
  queued: ["Saved, will send when the API is back",
    "The dashboard API could not be reached, so the full report is " +
    "queued in this browser and will be sent automatically."],
  "queued-without-video": ["Saved without the video",
    "The API could not be reached and storage was too full for the " +
    "video, so the report is queued without it."],
  "queued-without-video-and-screenshot": ["Saved as text only",
    "The API could not be reached and storage was too full for the " +
    "screenshot and video, so only the text and logs are queued."],
};

if (error) {
  icon.textContent = "!";
  heading.textContent = "Capture did not happen";
  chrome.storage.local.get(["captureError"], ({ captureError }) => {
    message.textContent = captureError ||
      "BugMark cannot capture this page. Open a normal website and try again.";
  });
} else if (STATES[status]) {
  [heading.textContent, message.textContent] = STATES[status];
}

// Copy Bug ID to clipboard
document.getElementById("btn-copy").addEventListener("click", () => {
  navigator.clipboard.writeText(bugId).then(() => {
    document.getElementById("btn-copy").textContent = "Copied!";
    setTimeout(() => {
      document.getElementById("btn-copy").textContent = "Copy";
    }, 1500);
  });
});

// "Report Another Bug" — open a new tab so the user can click
// the BugMark extension icon on a real page
document.getElementById("btn-another").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://newtab" }, () => {
    chrome.tabs.getCurrent((tab) => {
      chrome.tabs.remove(tab.id);
    });
  });
});

// "Close" — close this tab
document.getElementById("btn-close").addEventListener("click", () => {
  chrome.tabs.getCurrent((tab) => {
    chrome.tabs.remove(tab.id);
  });
});
