# BugMark

<img src="icon.svg" alt="BugMark logo" width="72" height="72" />

BugMark is a full-stack bug reporting platform that helps teams capture
visual bug reports with complete technical evidence, triage them
intelligently, and track them to resolution in one workspace. It brings a
Chrome extension, a team dashboard, and a secure backend together so a bug
report arrives with everything a developer needs to reproduce and fix it.

**Find it, track it, fix it.**

**[▶ Live dashboard demo](https://muneeebmalik.github.io/BugMark/?demo=1)**

[![CI](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml/badge.svg)](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml)

## Table of Contents

1. [Explore the screenshots](#product-tour)
2. [See the engineering](#engineering-highlights)
3. [Live demo](https://muneeebmalik.github.io/BugMark/?demo=1)
4. [Source code](https://github.com/muneeebmalik/BugMark)
5. [About the authors](#about-the-authors)

## The problem it addresses

Bug reports are often incomplete. A message like "the button does not work"
arrives without a screenshot, without browser details, and without the
network or console errors that caused it. Developers then spend time
reproducing an issue they cannot see. BugMark connects those needs through a
shared workflow: capture the bug where it happens, attach the evidence
automatically, triage it with smart suggestions, and track it to resolution
from the same underlying report.

## What users can do

| Capability | What it delivers |
| --- | --- |
| **Visual capture** | Capture the visible tab, a selected area, the full page, a single element, or a short video recording. |
| **Annotation** | Mark the exact problem with pen, arrow, box, and text tools, and blur sensitive information before submitting. |
| **Automatic evidence** | Every report carries network logs, console logs, page URL, and environment details captured at the moment of failure. |
| **Smart triage** | Severity, assignee, and root-cause suggestions, duplicate detection, urgency scoring, and SLA tracking. |
| **Team workspace** | Workspaces, projects, board, analytics, calendar, sprint view, and weekly reports for the whole team. |
| **Guest reporting** | Anyone can report a bug through a public link without an account, with spam protection and a tracking ID. |

## A complete reporting workflow

1. **Capture.** Click the extension and capture the tab, an area, the full
   page, an element, or a video.
2. **Annotate.** Draw on the screenshot, blur private data, and describe the
   issue.
3. **Submit.** The report is sent with network and console evidence, or
   queued offline and delivered when the connection returns.
4. **Triage.** The dashboard suggests severity and assignee, flags
   duplicates, and starts the SLA clock.
5. **Fix and track.** The team moves the bug across the board, comments, and
   resolves it with full history.

## Product tour

Click any screenshot to open the live project.

### 1. Chrome extension

Capture and annotation happen inside the browser, where the bug was found.

[![BugMark extension popup and annotation editor](docs/extension-showcase.svg)](https://muneeebmalik.github.io/BugMark/extension/popup.html)

*Left: the extension popup — capture the tab, select an area, capture the
full page, pick an element, or record a 30-second video (or press
`Ctrl+Shift+B` anywhere). Right: the annotation editor — mark the captured
screenshot with pen, blur, arrow, box and text, add a title and priority,
and submit; network logs, console errors and browser/OS info attach
automatically. (Showcase illustration of the extension UI; click to open
the real popup page, or see the [annotation editor](https://muneeebmalik.github.io/BugMark/extension/annotate.html).)*

### 2. Overview dashboard

A central workspace for bug activity, workspaces, projects, and team
workload.

[![BugMark dashboard](docs/screenshots/dashboard.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1&v=49#dashboard)

*Team dashboard: KPI cards, bug heatmap, workspace list with bug counts,
recent bugs and activity. Click a workspace to see its projects, click a
project for its team, bugs reported and % finished.*

### 3. Analytics

Severity, trend, workload, and SLA performance computed from real report
data.

[![BugMark analytics](docs/screenshots/analytics.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1&v=49#analytics)

*Analytics in square chart boxes: status donut, severity by project,
weekly bug trend, workload and key insights computed from the bug data.*

### 4. My Bugs

Every bug assigned to you, with status, priority, and due dates.

[![BugMark My Bugs](docs/screenshots/bugs.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1&v=49#bugs)

*Bug list with search, filters and tabs; open any bug for its annotated
screenshot, network/console logs, comments and smart-triage suggestions.*

## Engineering highlights

### Evidence captured at the source

The extension records network requests and console output in a bounded
buffer and attaches them to the report. Sensitive sites are skipped,
secrets are redacted, and permissions are requested only when capture
starts.

### Reports grounded in evidence

Analytics, SLA figures, and sprint progress are computed from stored report
events. Sample data is clearly labelled and can be hidden or cleared, so
real numbers are never mixed with demo numbers.

### Controlled, secure backend

FastAPI handles authenticated requests with JWT, role-based authorization,
rate limits, payload caps, and structured logging. Guest and extension
submissions are validated and spam-protected.

### Product interface and repeatable delivery

The dashboard is a full-window workspace with a professional theme toggle,
keyboard shortcuts, drag-and-drop board, and Urdu RTL support. Every push
runs unit tests, backend tests with a coverage gate, linting, and a real
browser smoke test in GitHub Actions.

## Architecture at a glance

```mermaid
flowchart LR
    User[Tester] --> Extension[Chrome Extension MV3]
    Extension --> API[FastAPI Backend]
    Dashboard[Team Dashboard] --> API
    Guest[Guest Reporter] --> API
    API --> DB[(MongoDB / SQLite)]
    API --> Engine[Smart Triage Engine]
```

### Bug lifecycle

```mermaid
flowchart LR
    New --> Triaged --> InProgress[In Progress] --> Resolved --> Closed
```

### Capture flow

```mermaid
flowchart LR
    Capture[Screenshot / Video] --> Annotate[Annotate + Blur]
    Annotate --> Evidence[Network + Console Logs]
    Evidence --> Submit[Submit Report]
    Submit --> Inbox[Dashboard Inbox]
```

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | JavaScript, HTML/CSS |
| Extension | Chrome Manifest V3 |
| API | Python, FastAPI, Pydantic |
| Database | MongoDB / SQLite |
| Deployment and automation | Docker, GitHub Actions, GitHub Pages |

## What this project demonstrates

| Skill area | Concrete work in the repository |
| --- | --- |
| **Full-stack development** | Extension, dashboard, authenticated APIs, and persisted reports. |
| **Backend system design** | Authorization model, offline queue, sync, and data integrity checks. |
| **Security engineering** | Least-privilege permissions, secret redaction, rate limiting, and XSS protection. |
| **Product thinking** | Guest reporting, smart triage, SLA tracking, and team analytics. |
| **Delivery and maintainability** | Modular code, automated tests, linting, and CI on every push. |

## About the authors

BugMark is the final year project of Muhammad Hashir, Muneeb Asif, and
Umar Ijaz, supervised by Ms. Malaika Pasha at IISAT Gujranwala.

## Run locally

```bash
# Dashboard
npm start                 # http://localhost:8000
npm test                  # 18 tests
npm run build             # rebuild src/app.js from src/modules/

# Backend
cd backend
pip install -r requirements.txt   # pinned; requirements-dev.txt adds tests/lint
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
docs/               Architecture notes and screenshots
.env.example        Backend environment variables (placeholders)
LICENSE             MIT license
```

Demo login accounts are for exploring the static demo only; real auth is
the backend JWT API.

## License

MIT — see [LICENSE](LICENSE).
