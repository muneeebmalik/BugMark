# BugMark Architecture

```
┌──────────────────────── Chrome Extension (MV3) ────────────────────────┐
│ popup.js        capture full tab / selected area, API settings          │
│ content.js      drag-to-select overlay, injects console hook            │
│ page-hook.js    captures console.error/warn + uncaught exceptions       │
│ background.js   network log buffer (100), offline report queue          │
│ annotate.js     pen / blur / text annotation, submit report             │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │ POST /api/bugs (JWT optional)
                               ▼
┌──────────────────────── FastAPI Backend ───────────────────────────────┐
│ auth.py         JWT (HS256) + PBKDF2 password hashing                   │
│ main.py         bugs CRUD, comments, stats, register/login              │
│ engine.py       urgency, SLA, duplicates, smart severity, root cause    │
│ db.py           MongoDB Atlas (MONGODB_URI) or SQLite fallback          │
└──────────────────────────────┬──────────────────────────────────────────┘
                               ▼
┌──────────────────────── Dashboard (static) ────────────────────────────┐
│ Inbox triage → Bugs → Board → Analytics, smart triage panel,            │
│ screenshot + network/console log viewer, SLA + urgency scoring          │
└─────────────────────────────────────────────────────────────────────────┘
```

## Design decisions

- **Extension reports land in Inbox**, not directly in the bug list, so a
  human triages before work starts.
- **Offline queue**: reports are stored in `chrome.storage.local` and
  retried on extension startup; a bug report is never lost because the
  server was down.
- **Smart triage without an AI API**: severity, root-cause hints, tags and
  duplicate detection use rules + token similarity over the captured logs,
  so the demo works for everyone with no key and no cost.
- **Privacy**: network/console logs can contain unrelated traffic; the
  reporter reviews them on the annotate screen before submitting, and can
  blur sensitive screenshot areas.
