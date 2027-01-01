# BugMark 📍

**Web Bug Reporting Tool with its own Workspace System**

Capture a bug from any web page — screenshot, annotations, network logs and
console errors — and send it straight into a team dashboard for triage.

**[▶ Live dashboard demo](https://muneeebmalik.github.io/BugMark/)**

[![CI](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml/badge.svg)](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml)

## Screenshots

### Dashboard
![Dashboard](https://api.microlink.io?url=https%3A%2F%2Fmuneeebmalik.github.io%2FBugMark%2F%3Fdemo%3D1%26v%3D44%23dashboard&screenshot=true&meta=false&embed=screenshot.url)

### My Bugs
![My Bugs](https://api.microlink.io?url=https%3A%2F%2Fmuneeebmalik.github.io%2FBugMark%2F%3Fdemo%3D1%26v%3D44%23bugs&screenshot=true&meta=false&embed=screenshot.url)

### Analytics
![Analytics](https://api.microlink.io?url=https%3A%2F%2Fmuneeebmalik.github.io%2FBugMark%2F%3Fdemo%3D1%26v%3D44%23analytics&screenshot=true&meta=false&embed=screenshot.url)

### Projects & Workspaces
![Projects](https://api.microlink.io?url=https%3A%2F%2Fmuneeebmalik.github.io%2FBugMark%2F%3Fdemo%3D1%26v%3D44%23projects&screenshot=true&meta=false&embed=screenshot.url)

### Kanban board
![Board](https://api.microlink.io?url=https%3A%2F%2Fmuneeebmalik.github.io%2FBugMark%2F%3Fdemo%3D1%26v%3D44%23board&screenshot=true&meta=false&embed=screenshot.url)

## How it works

1. **Capture** — Click the BugMark extension (or press `Ctrl+Shift+B`) on any
   page. Capture the visible tab or drag to select an area.
2. **Annotate** — Draw with the pen, blur sensitive areas, add text labels.
   Network requests (last 100) and console errors are attached automatically,
   along with browser/OS/screen info.
3. **Report** — Add title, description and priority. The report is sent to
   the BugMark API; if the server is unreachable it is queued offline and
   retried automatically.
4. **Triage** — Reports land in the dashboard **Inbox**. Smart triage suggests
   severity and assignee, flags possible duplicates, and hints at the root
   cause from the logs (e.g. "5xx errors — likely a backend issue").

## Features

- 🧩 **Chrome extension (Manifest V3)** — full-page/area capture, annotation
  (pen, blur/redact, text, undo/redo), network + console log capture,
  environment info, offline report queue, keyboard shortcut
- 🏠 **Dashboard** — inbox triage, bug detail with annotated screenshot and
  logs, search/filter/sort, comments, CSV export
- 🔥 **Urgency score + SLA tracking** — Critical 24h, High 72h, Medium 7d,
  Low 14d, with overdue alerts
- 🤖 **Smart triage** — severity suggestion, root-cause hints, auto tags,
  duplicate detection, assignee suggestion (no API key needed)
- 📋 **Kanban board** — Inbox → Open → In Progress → In Review → Resolved → Closed
- 📊 **Analytics** — square chart boxes, status donut, severity by project, bug trend, key insights, weekly report
- 🗂️ **Workspaces → Projects → Team** — click a workspace to see its projects, click a project for team members, bugs reported and % finished
- 🔐 **Login + roles** — Project Lead, Developer, Tester, Admin demo accounts, guest reporter link
- 📅 **Calendar, Sprint, SLA, Activity, AI Insights, Integrations** pages
- ⚙️ **FastAPI backend** — JWT auth, bug CRUD, comments, stats;
  MongoDB Atlas or SQLite, Docker, Render blueprint
- 🌙 Full-screen purple dashboard, dark/light pill toggle, Ctrl+K search

## Run locally

```bash
# Dashboard
npm start                 # http://localhost:8000
npm test                  # 9 engine tests

# Backend
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000    # docs at /docs

# Extension
# 1. Open chrome://extensions, enable Developer mode
# 2. "Load unpacked" → select the extension/ folder
# 3. In the popup, set API URL to http://localhost:8000
```

## Project structure

```
extension/          Chrome extension (original FYP code, extended)
index.html          Dashboard (GitHub Pages)
src/bugmark.js      Engine: urgency, SLA, duplicates, smart triage
src/app.js          Dashboard UI
backend/app/        FastAPI API, JWT auth, MongoDB/SQLite storage
tests/              Engine unit tests
docs/               Architecture notes
```

## About this project

BugMark was the final-year project of **Muhammad Hashir, Muneeb Asif and
Umar Ijaz** at IISAT Gujranwala (BS Computer Science, Fall 2022–2026),
supervised by Ms. Malaika Pasha. The Chrome extension is the original FYP
code; the dashboard and backend were rebuilt from the FYP documentation and
extended with console capture, offline queueing and smart triage.

## Roadmap

- [ ] ClickUp / Slack integrations
- [ ] Guest reporter links for clients
- [ ] Full-page scrolling capture
- [ ] Deploy backend and connect the live dashboard
