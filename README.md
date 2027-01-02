# BugMark

<img src="icon.svg" alt="BugMark logo" width="72" height="72" />

Our final year project started with a familiar annoyance. Someone on the
team would say "the button does not work", and the rest of us would spend
half an hour trying to reproduce a bug we could not see. No screenshot. No
browser details. No idea what the network request returned.

BugMark is our answer to that. A Chrome extension captures the bug where it
happens, attaches the technical evidence automatically, and sends it to a
team dashboard where it can be triaged and tracked until it is fixed.

**[Open the live dashboard demo](https://muneeebmalik.github.io/BugMark/?demo=1)**

[![CI](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml/badge.svg)](https://github.com/muneeebmalik/BugMark/actions/workflows/ci.yml)

## How the pieces fit together

There are three parts. The extension is what a tester touches. The
dashboard is where the team works. A FastAPI backend sits between them
with JWT auth, role checks, and storage in MongoDB or SQLite.

```mermaid
flowchart LR
    Tester --> Extension[Chrome extension MV3]
    Extension --> API[FastAPI backend]
    Dashboard[Team dashboard] --> API
    Guest[Guest reporter] --> API
    API --> DB[(MongoDB / SQLite)]
```

A report moves through a simple lifecycle: Inbox, Open, In Progress,
In Review, Resolved, Closed. New reports land in the Inbox for triage. The dashboard suggests severity and an assignee when a
report lands, flags likely duplicates, and starts an SLA clock based on
severity. Those suggestions come from rules in the engine, not from a
model, so they are easy to inspect and argue with.

## Capturing a bug

The extension can grab the visible tab, a selected area, the full page, a
single element, or a short video. After capture you annotate the image
with pen, arrow, box, or text tools. There is a blur tool for hiding
private data before you submit, and an auto-blur pass for common sensitive
fields.

While you work, the extension keeps a bounded buffer of network requests
and console output. That buffer travels with the report, along with the
page URL and environment details. If you are offline, the report goes into
a queue with retry and backoff instead of being lost. Permissions are
requested when capture starts, not at install time, and known sensitive
sites are skipped.

Guests do not need an account. A public link lets anyone file a report,
with spam protection and a tracking ID so they can follow up.

## The dashboard

[![BugMark dashboard](docs/screenshots/dashboard.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1#dashboard)

Workspaces contain projects, projects contain bugs. Clicking a workspace
opens its projects, clicking a project opens its team and numbers. There
is a drag and drop board, a calendar, a sprint view, and weekly reports.

[![BugMark analytics](docs/screenshots/analytics.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1#analytics)

Analytics are computed from the stored reports: severity mix, weekly
trend, workload per member, SLA performance. Sample data is labelled and
can be hidden or cleared, because demo numbers mixed into real ones would
make every chart a lie.

[![BugMark My Bugs](docs/screenshots/bugs.jpg)](https://muneeebmalik.github.io/BugMark/?demo=1#bugs)

The extension itself looks like this:

[![BugMark extension popup and annotation editor](docs/extension-showcase.svg)](https://muneeebmalik.github.io/BugMark/extension/popup.html)

That image is an illustration of the popup and annotation editor. Click it
to open the real popup page.

## Engineering notes

The triage engine in `src/bugmark.js` is plain functions with no UI
dependency, which makes it straightforward to test. It handles urgency
scoring, SLA maths including business hours, duplicate detection by text
similarity, and the severity and assignee suggestions. The backend carries
a Python port of the same engine so API responses match what the dashboard
shows.

On the backend side: JWT auth with pinned algorithm, PBKDF2 password
hashing, role-based authorization, rate limits, and payload caps. Guest
and extension submissions are validated before they touch storage.

The dashboard is vanilla JavaScript split into modules under
`src/modules/`, concatenated into `src/app.js` by a small build script. It
has a theme toggle, keyboard shortcuts (Ctrl+K search), and an Urdu RTL
mode. Every push runs frontend tests, backend tests with a coverage gate,
linting, and a browser smoke test in GitHub Actions.

One limitation worth stating: the live demo is a static build. The demo login
accounts exist so you can explore the interface. Real authentication is
the backend JWT API, which is not deployed for the public demo.

## Stack

JavaScript and HTML/CSS on the front. Chrome Manifest V3 for the
extension. Python with FastAPI and Pydantic for the API. MongoDB or
SQLite for storage. Docker, GitHub Actions, and GitHub Pages for delivery.

## Running it locally

```bash
# Dashboard on http://localhost:8000
npm start
npm test

# Backend on http://localhost:8001 (a different port, so both can run
# at the same time)
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

The dashboard source lives in `src/modules/`. GitHub Pages serves the
repo as-is with no bundler, so the concatenated bundle `src/app.js` is
committed on purpose. After editing a module, run `npm run build` and
commit the regenerated `src/app.js` with your change; a test fails if
the two drift apart.

For the extension, open chrome://extensions, turn on Developer mode,
choose "Load unpacked", and select the `extension/` folder. The API URL
starts empty on purpose, because there is no public BugMark backend to
point it at. Set it in the popup to your own backend address (for local
development that is `http://localhost:8001`). Until you do, reports are
queued safely in the browser and sent once an API URL is set.

## Layout of the repo

```
extension/       Chrome extension
index.html       Dashboard entry (GitHub Pages)
src/bugmark.js   Triage engine
src/modules/     Dashboard source modules
src/app.js       Built bundle, edit the modules instead
backend/app/     FastAPI API and storage
tests/           Engine tests
docs/            Screenshots and notes
```

## Who built it

BugMark is the final year project of Muhammad Hashir, Muneeb Asif, and
Umar Ijaz at IISAT Gujranwala, supervised by Ms. Malaika Pasha.

MIT licensed. See [LICENSE](LICENSE).
