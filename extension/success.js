// success.js — BugMark
// Handles the success screen: shows bug ID, copy, close, report another.

// Read the bug ID from the URL query string (?id=BUG-0427-XXXX)
const params = new URLSearchParams(window.location.search);
const bugId  = params.get("id") || "—";

// Display the bug ID
document.getElementById("bug-id-value").textContent = bugId;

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
    // Close this success tab after opening the new tab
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
