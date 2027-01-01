"""BugMark engine: urgency, SLA, duplicate detection, statistics."""

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

Bug = dict[str, Any]  # payload shape mirrors src/bugmark.js @typedef Bug

STATUSES = ["Inbox", "Open", "In Progress", "In Review", "Resolved", "Closed"]
SEVERITIES = ["Critical", "High", "Medium", "Low"]
PRIORITIES = ["P0", "P1", "P2", "P3"]
SLA_HOURS = {"Critical": 24, "High": 72, "Medium": 168, "Low": 336}
SEVERITY_WEIGHT = {"Critical": 40, "High": 30, "Medium": 18, "Low": 8}
PRIORITY_WEIGHT = {"P0": 35, "P1": 25, "P2": 15, "P3": 5}
WORKSPACE_PROJECTS: dict[str, list[str]] = {
    "Mobile App": ["Android App", "iOS App", "Push Service", "Offline Sync", "App Analytics"],
    "Web Platform": ["Customer Portal", "Admin Dashboard", "Landing Pages", "SEO Tools", "Web Analytics", "Web App", "Website"],
    "API & Backend": ["Auth Service", "Payments API", "Search Service", "Notifications", "File Storage", "API"],
    "Design System": ["UI Components", "Icons Library", "Brand Kit", "Design Tokens", "Prototypes"],
    "E-commerce": ["Storefront", "Cart & Checkout", "Orders", "Inventory", "Seller Center", "Guest reports"],
    "Default": ["General"],
}


def slug_id(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(name or "general").lower().replace("&", "and"))
    return slug.strip("-") or "general"


def workspace_for_project(project: str) -> Optional[str]:
    for ws, projects in WORKSPACE_PROJECTS.items():
        if project in projects:
            return ws
    return None


def integrity_errors(bug: Bug) -> list[str]:
    errors: list[str] = []
    owner = workspace_for_project(bug.get("project", ""))
    ws = bug.get("workspace") or "Default"
    if owner and ws != "Default" and ws != owner:
        errors.append(f'Project "{bug.get("project")}" belongs to workspace "{owner}", not "{ws}"')
    if bug.get("workspaceId") and bug["workspaceId"] != slug_id(ws):
        errors.append("workspaceId does not match workspace")
    if bug.get("projectId") and bug["projectId"] != slug_id(bug.get("project") or "General"):
        errors.append("projectId does not match project")
    return errors


def business_hours_between(start: datetime, end: datetime,
                           work_start: int = 9, work_end: int = 17) -> float:
    """Mon-Fri work-hours between two datetimes (mirrors JS engine)."""
    if end <= start:
        return 0.0
    hours, cursor = 0.0, start
    while cursor < end:
        day_end = cursor.replace(hour=work_end, minute=0, second=0, microsecond=0)
        seg_end = min(end, day_end)
        if cursor.weekday() < 5:
            seg_start = cursor
            if seg_start.hour < work_start:
                seg_start = seg_start.replace(hour=work_start, minute=0, second=0, microsecond=0)
            if seg_end > seg_start:
                hours += (seg_end - seg_start).total_seconds() / 3600
        cursor = (cursor + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return round(hours, 2)


def _parse_dt(value):
    if isinstance(value, datetime):
        return value
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


def is_open(bug: Bug) -> bool:
    return bug.get("status") not in ("Resolved", "Closed")


def age_hours(bug: Bug, now: Optional[datetime] = None) -> float:
    now = now or datetime.now(timezone.utc)
    return max(0.0, (now - _parse_dt(bug["createdAt"])).total_seconds() / 3600)


def sla_age_hours(bug: Bug, now: Optional[datetime] = None, business_hours: bool = False) -> float:
    now = now or datetime.now(timezone.utc)
    if business_hours:
        return business_hours_between(_parse_dt(bug["createdAt"]), now)
    return age_hours(bug, now)


def is_overdue(bug: Bug, now: Optional[datetime] = None, business_hours: bool = False) -> bool:
    return is_open(bug) and sla_age_hours(bug, now, business_hours) > SLA_HOURS[bug["severity"]]


def urgency_score(bug: Bug, now: Optional[datetime] = None, business_hours: bool = False) -> int:
    if not is_open(bug):
        return 0
    sla_ratio = min(1.5, sla_age_hours(bug, now, business_hours) / SLA_HOURS[bug["severity"]])
    score = SEVERITY_WEIGHT[bug["severity"]] + PRIORITY_WEIGHT[bug["priority"]] + sla_ratio * 25
    return min(100, round(score))


def _tokens(text=""):
    return {w for w in re.sub(r"[^a-z0-9 ]", " ", str(text).lower()).split() if len(w) > 2}


def similarity(a: Bug, b: Bug) -> int:
    ta = _tokens(f"{a.get('title','')} {a.get('description','')}")
    tb = _tokens(f"{b.get('title','')} {b.get('description','')}")
    if not ta or not tb:
        return 0
    return round(len(ta & tb) / len(ta | tb) * 100)


def find_duplicates(candidate: Bug, bugs: list[Bug], threshold: int = 25) -> list[dict]:
    entries = [{"bug": b, "score": similarity_v2(candidate, b)}
               for b in bugs if b.get("id") != candidate.get("id")]
    return sorted((e for e in entries if e["score"] >= threshold),
                  key=lambda e: e["score"], reverse=True)


def enrich(bug: Bug, now: Optional[datetime] = None) -> Bug:
    return {**bug, "urgency": urgency_score(bug, now), "overdue": is_overdue(bug, now)}


def stats(bugs: list[Bug], now: Optional[datetime] = None) -> dict:
    by_status = {s: 0 for s in STATUSES}
    by_severity = {s: 0 for s in SEVERITIES}
    by_project, by_assignee, resolved_hours = {}, {}, []
    overdue = 0
    for bug in bugs:
        by_status[bug["status"]] = by_status.get(bug["status"], 0) + 1
        by_severity[bug["severity"]] = by_severity.get(bug["severity"], 0) + 1
        by_project[bug["project"]] = by_project.get(bug["project"], 0) + 1
        if is_open(bug):
            by_assignee[bug["assignee"]] = by_assignee.get(bug["assignee"], 0) + 1
        if is_overdue(bug, now):
            overdue += 1
        if bug.get("resolvedAt"):
            resolved_hours.append(
                (_parse_dt(bug["resolvedAt"]) - _parse_dt(bug["createdAt"])).total_seconds() / 3600)
    open_count = sum(1 for b in bugs if is_open(b))
    return {
        "total": len(bugs), "open": open_count, "resolved": len(bugs) - open_count,
        "overdue": overdue,
        "criticalOpen": sum(1 for b in bugs if is_open(b) and b["severity"] == "Critical"),
        "resolutionRate": round((len(bugs) - open_count) / len(bugs) * 100) if bugs else 0,
        "avgResolutionHours": round(sum(resolved_hours) / len(resolved_hours)) if resolved_hours else None,
        "byStatus": by_status, "bySeverity": by_severity,
        "byProject": by_project, "byAssignee": by_assignee,
    }


def suggest_severity(bug: Bug) -> str:
    logs = bug.get("networkLogs") or []
    server_errors = sum(1 for l in logs if (l.get("statusCode") or 0) >= 500)
    text = f"{bug.get('title','')} {bug.get('description','')} {bug.get('pageUrl','')}".lower()
    if server_errors >= 2 or any(w in text for w in ("payment", "checkout", "crash", "security")):
        return "Critical"
    if server_errors == 1 or len(bug.get("consoleLogs") or []) >= 3 or "login" in text:
        return "High"
    if any(w in text for w in ("typo", "alignment", "color")):
        return "Low"
    return "Medium"


def root_cause_hints(bug: Bug) -> list[str]:
    hints, logs = [], bug.get("networkLogs") or []
    codes = [l.get("statusCode") or 0 for l in logs]
    if any(c >= 500 for c in codes):
        hints.append("Server errors (5xx) in network logs — likely a backend issue.")
    if 404 in codes:
        hints.append("404 responses — a route or asset is missing.")
    if 401 in codes or 403 in codes:
        hints.append("401/403 responses — authentication or permission problem.")
    if any("undefined" in str(c.get("message", "")) for c in bug.get("consoleLogs") or []):
        hints.append("Console shows undefined/null errors — a missing value in code.")
    return hints


# --- Shared config + improved duplicate detection (mirrored in src/bugmark.js;
# keep both in sync — tests on both sides pin the same examples) ---
CONFIG = {"slaHours": SLA_HOURS, "duplicateThreshold": 25,
          "severityWeight": SEVERITY_WEIGHT, "priorityWeight": PRIORITY_WEIGHT}
_STOP = {"the", "and", "for", "with", "when", "after", "before", "this", "that",
         "from", "into", "not", "are", "was", "has", "have", "bug", "issue"}
_SYNONYMS = {"crashes": "crash", "crashing": "crash", "fails": "fail",
             "failing": "fail", "failure": "fail", "error": "fail",
             "signin": "login", "signup": "register", "slow": "performance",
             "lag": "performance", "timeout": "performance"}


def _stem(word: str) -> str:
    for suffix in ("ing", "edly", "ed", "es", "s"):
        if len(word) > 4 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def _tokens_v2(text: str = "") -> set:
    out = set()
    for w in re.sub(r"[^a-z0-9 ]", " ", str(text).lower()).split():
        if len(w) <= 2 or w in _STOP:
            continue
        out.add(_SYNONYMS.get(w, _stem(w)))
    return out


def similarity_v2(a: Bug, b: Bug) -> int:
    """Stemmed, synonym-aware Jaccard (title weighted by repetition)."""
    ta = _tokens_v2(f"{a.get('title','')} {a.get('title','')} {a.get('description','')}")
    tb = _tokens_v2(f"{b.get('title','')} {b.get('title','')} {b.get('description','')}")
    if not ta or not tb:
        return 0
    return round(len(ta & tb) / len(ta | tb) * 100)
