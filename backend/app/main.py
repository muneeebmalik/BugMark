"""BugMark API — bug reporting + project management.

Run: uvicorn app.main:app --reload --port 8000   Docs: /docs
"""

import json
import logging
import os
import re
import sqlite3
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator, model_validator

from . import db
from .auth import create_token, hash_password, verify_password, verify_token
from .engine import (PRIORITIES, SEVERITIES, STATUSES, enrich,
                     find_duplicates, integrity_errors, root_cause_hints,
                     slug_id, stats, suggest_severity,
                     workspace_for_project)

# Payload caps: extension screenshots/videos are data URLs, so cap generously
# but finitely — an unbounded string is a memory/DoS vector.
MAX_SCREENSHOT_CHARS = 2_000_000      # ~1.5 MB image
MAX_VIDEO_CHARS = 8_000_000           # ~6 MB webm
MAX_LOG_ENTRIES = 100
MAX_JSON_CHARS = 20_000               # environment / element blobs

log = logging.getLogger("bugmark.api")
# In-memory rate limits (per IP / email+IP). Single-instance only; for
# multi-instance prod put a shared store / reverse-proxy limit in front.
_login_attempts: dict[str, list[float]] = {}
_create_attempts: dict[str, list[float]] = {}
_register_attempts: dict[str, list[float]] = {}


def _rate_limit(bucket: dict, key: str, limit: int, window: int = 900) -> None:
    now = time.time()
    hits = [t for t in bucket.get(key, []) if now - t < window]
    if len(hits) >= limit:
        raise HTTPException(429, "Too many requests, try again later")
    bucket[key] = hits + [now]


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _new_bug_id() -> str:
    """Collision-resistant id; a restart can never reissue an existing one."""
    return "BUG-" + secrets.token_hex(8).upper()  # 64-bit, collision-safe


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="BugMark API",
              description="Web bug reporting tool with project management.",
              version="1.2.0", lifespan=lifespan)
_cors = [o.strip() for o in os.environ.get(
    "BUGMARK_CORS_ORIGINS",
    "https://muneeebmalik.github.io,http://localhost:8000,"
    "http://127.0.0.1:8000,http://localhost:5500,http://127.0.0.1:5500",
).split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_cors,
                   allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type", "X-Total-Count"],
                   expose_headers=["X-Total-Count"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    started = time.time()
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if os.environ.get("BUGMARK_ENV", "").lower() in ("prod", "production"):
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    log.info("%s %s -> %s (%.0fms)", request.method, request.url.path,
             response.status_code, (time.time() - started) * 1000)
    return response


_SECRET_RE = re.compile(
    r"(?i)(token|password|passwd|secret|api[_-]?key|authorization|cookie|session)"
    r"([=:\s]+)[^&\s;]+")


def _redact(text: str) -> str:
    """Strip credentials/tokens out of URLs and log lines before storage."""
    return _SECRET_RE.sub(r"\1\2[redacted]", str(text))


class BugIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=10_000)
    steps: str = Field(default="", max_length=10_000)
    project: str = Field(default="General", max_length=120)
    projectId: str = Field(default="", max_length=120)
    workspace: str = Field(default="Default", max_length=120)
    workspaceId: str = Field(default="", max_length=120)
    # Guest-form honeypot: humans never fill this hidden field; bots do.
    website: str = Field(default="", max_length=200)
    reporter: str = Field(default="Muneeb Asif", max_length=120)
    assignee: str = Field(default="Unassigned", max_length=120)
    severity: str = Field(default="Medium", max_length=20)
    priority: str = Field(default="P2", max_length=20)
    status: str = Field(default="Open", max_length=30)
    tags: list[str] = Field(default=[], max_length=20)
    pageUrl: str = Field(default="", max_length=2048)
    pageTitle: str = Field(default="", max_length=300)
    screenshot: str | None = Field(default=None, max_length=MAX_SCREENSHOT_CHARS)
    networkLogs: list[dict] = Field(default=[], max_length=MAX_LOG_ENTRIES)
    consoleLogs: list[dict] = Field(default=[], max_length=MAX_LOG_ENTRIES)
    environment: dict | None = None
    element: dict | None = None
    videoDataUrl: str | None = Field(default=None, max_length=MAX_VIDEO_CHARS)

    @field_validator("tags")
    @classmethod
    def _tag_lengths(cls, v: list[str]) -> list[str]:
        if any(len(t) > 50 for t in v):
            raise ValueError("each tag must be <= 50 characters")
        return v

    @field_validator("screenshot")
    @classmethod
    def _screenshot_scheme(cls, v: str | None) -> str | None:
        if v and not v.startswith(("data:image/", "https://")):
            raise ValueError("screenshot must be a data:image/ URL or https URL")
        return v

    @field_validator("videoDataUrl")
    @classmethod
    def _video_scheme(cls, v: str | None) -> str | None:
        if v and not v.startswith(("data:video/", "https://")):
            raise ValueError("videoDataUrl must be a data:video/ URL or https URL")
        return v

    @field_validator("pageUrl")
    @classmethod
    def _page_url_scheme(cls, v: str) -> str:
        if v and not v.startswith(("https://", "http://")):
            raise ValueError("pageUrl must be an http(s) URL")
        return _redact(v)

    @field_validator("networkLogs", "consoleLogs")
    @classmethod
    def _sanitize_logs(cls, v: list[dict]) -> list[dict]:
        clean = []
        for entry in v:
            item = {}
            for key in ("method", "url", "statusCode", "level", "message", "at"):
                if key in entry:
                    val = entry[key]
                    item[key] = _redact(str(val))[:500] if isinstance(val, str) else val
            clean.append(item)
        return clean

    @field_validator("environment", "element")
    @classmethod
    def _sanitize_blob(cls, v: dict | None) -> dict | None:
        if not v:
            return v
        allowed = {"userAgent", "language", "platform", "screen", "capturedAt",
                   "tag", "id", "classes", "text", "selector"}
        return {k: _redact(str(val))[:300] for k, val in v.items() if k in allowed}

    @model_validator(mode="after")
    def _blob_sizes(self):
        for name in ("environment", "element", "networkLogs", "consoleLogs"):
            value = getattr(self, name)
            if value is not None and len(json.dumps(value)) > MAX_JSON_CHARS * 5:
                raise ValueError(f"{name} payload too large")
        return self


class BugPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=10_000)
    assignee: str | None = Field(default=None, max_length=120)
    severity: str | None = Field(default=None, max_length=20)
    priority: str | None = Field(default=None, max_length=20)
    status: str | None = Field(default=None, max_length=30)
    tags: list[str] | None = Field(default=None, max_length=20)
    workspace: str | None = Field(default=None, max_length=120)
    workspaceId: str | None = Field(default=None, max_length=120)
    project: str | None = Field(default=None, max_length=120)
    projectId: str | None = Field(default=None, max_length=120)
    version: int | None = None  # optimistic-concurrency check


class CommentIn(BaseModel):
    author: str = Field(default="Muneeb Asif", max_length=120)
    text: str = Field(min_length=1, max_length=2000)


def _normalize_relations(bug: dict) -> dict:
    """Fill canonical workspace + slug ids; reject broken relations."""
    owner = workspace_for_project(bug.get("project") or "General")
    if (not bug.get("workspace") or bug["workspace"] == "Default") and owner:
        bug["workspace"] = owner
    bug["workspace"] = bug.get("workspace") or "Default"
    bug["project"] = bug.get("project") or "General"
    bug["workspaceId"] = slug_id(bug["workspace"])
    bug["projectId"] = slug_id(bug["project"])
    return bug


def _validate(bug: dict) -> None:
    errors = integrity_errors(bug)
    if errors:
        raise HTTPException(422, "; ".join(errors))
    if bug["severity"] not in SEVERITIES:
        raise HTTPException(422, f"severity must be one of {SEVERITIES}")
    if bug["priority"] not in PRIORITIES:
        raise HTTPException(422, f"priority must be one of {PRIORITIES}")
    if bug["status"] not in STATUSES:
        raise HTTPException(422, f"status must be one of {STATUSES}")


def current_user(authorization: str = Header(default="")) -> dict:
    """Required auth for read/write API routes.

    Bug *creation* stays open so the guest reporter link and the Chrome
    extension (which may not have a token yet) can still file reports;
    those land in the Inbox for triage. Everything that reads, changes or
    deletes existing data requires a valid JWT.
    """
    claims = verify_token(authorization.removeprefix("Bearer ").strip())
    if not claims:
        raise HTTPException(401, "Login required")
    user = db.get_user(claims["sub"])
    if not user or claims.get("tv", 0) != user.get("tokenVersion", 0):
        raise HTTPException(401, "Session revoked, login again")
    return {"sub": user["email"], "role": user.get("role", "member"),
            "name": user.get("name", user["email"])}


def require_role(*roles: str):
    def _check(user: dict = Depends(current_user)) -> dict:
        if user.get("role") not in roles:
            raise HTTPException(403, "Insufficient role for this action")
        return user
    return _check


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "bugmark-api", "version": app.version}


@app.post("/api/bugs", status_code=201)
@app.post("/api/v1/bugs", status_code=201, include_in_schema=False)
def create_bug(payload: BugIn, request: Request,
               authorization: str = Header(default="")) -> dict:
    # Guest/extension creation stays open (triage inbox) but is rate-limited
    # per IP so it cannot be used as an unbounded spam/DoS vector.
    _rate_limit(_create_attempts, _client_ip(request), limit=30, window=900)
    if payload.website.strip():  # honeypot tripped -> bot; pretend success
        return {"id": "BUG-GUEST", "trackingId": "BUG-GUEST", "status": "Inbox",
                "suggestedSeverity": "Medium", "rootCauseHints": [],
                "possibleDuplicates": []}
    now = datetime.now(timezone.utc).isoformat()
    data = payload.model_dump()
    data.pop("website", None)
    data = _normalize_relations(data)
    priority_words = {"critical": "P0", "high": "P1", "medium": "P2", "low": "P3"}
    data["priority"] = priority_words.get(str(data["priority"]).lower(), data["priority"])
    if data["status"] == "Open" and data.get("screenshot"):
        data["status"] = "Inbox"  # extension reports land in triage
    owner = None
    claims = verify_token(authorization.removeprefix("Bearer ").strip())
    if claims:
        owner = claims["sub"]
    bug = {**data, "id": _new_bug_id(), "version": 1, "ownerEmail": owner,
           "comments": [], "createdAt": now, "updatedAt": now, "resolvedAt": None}
    _validate(bug)
    duplicates = find_duplicates(bug, db.list_bugs(limit=200))
    for _ in range(5):  # id-collision retry
        try:
            created = db.create_bug(bug)
            break
        except Exception:
            bug = {**bug, "id": _new_bug_id()}
    else:
        raise HTTPException(500, "Could not allocate a bug id")
    return {**enrich(created), "trackingId": created["id"],
            "suggestedSeverity": suggest_severity(created),
            "rootCauseHints": root_cause_hints(created),
            "possibleDuplicates": [{"id": d["bug"]["id"], "title": d["bug"]["title"],
                                    "score": d["score"]} for d in duplicates]}


def _summary(bug: dict) -> dict:
    """List view without heavy media/logs (detail endpoint returns all)."""
    light = {k: v for k, v in bug.items()
             if k not in ("screenshot", "videoDataUrl", "networkLogs", "consoleLogs")}
    light["hasScreenshot"] = bool(bug.get("screenshot"))
    return enrich(light)


@app.get("/api/bugs")
@app.get("/api/v1/bugs", include_in_schema=False)
def list_bugs(status: str = "", severity: str = "", project: str = "",
              workspace: str = "", limit: int = 100, offset: int = 0,
              user: dict = Depends(current_user)) -> list[dict]:
    limit = max(1, min(limit, 500))
    offset = max(0, offset)
    bugs = db.list_bugs(limit=limit, offset=offset, status=status,
                        severity=severity, project=project, workspace=workspace)
    return sorted((_summary(b) for b in bugs),
                  key=lambda b: b["urgency"], reverse=True)


@app.get("/api/bugs/{bug_id}")
@app.get("/api/v1/bugs/{bug_id}", include_in_schema=False)
def get_bug(bug_id: str, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    return enrich(bug)


def _can_modify(bug: dict, user: dict) -> bool:
    """Admins/leads modify anything; members only bugs they own, reported,
    are assigned to, or unclaimed guest reports (triage)."""
    if user.get("role") in ("admin", "lead"):
        return True
    identities = {user.get("sub"), user.get("name")}
    return (bug.get("ownerEmail") in identities or bug.get("reporter") in identities
            or bug.get("assignee") in identities or not bug.get("ownerEmail"))


@app.patch("/api/bugs/{bug_id}")
@app.patch("/api/v1/bugs/{bug_id}", include_in_schema=False)
def patch_bug(bug_id: str, patch: BugPatch, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    if not _can_modify(bug, user):
        raise HTTPException(403, "You can only modify your own or assigned bugs")
    updates = patch.model_dump(exclude_none=True)
    expected = updates.pop("version", None)
    bug.update(updates)
    bug = _normalize_relations(bug)
    bug["version"] = bug.get("version", 1) + 1
    _validate(bug)
    now = datetime.now(timezone.utc).isoformat()
    bug["updatedAt"] = now
    if bug["status"] in ("Resolved", "Closed") and not bug.get("resolvedAt"):
        bug["resolvedAt"] = now
    if bug["status"] not in ("Resolved", "Closed"):
        bug["resolvedAt"] = None
    updated = db.update_bug(bug, expected_version=expected)
    if updated is None:
        raise HTTPException(409, "Bug was changed by someone else, reload and retry")
    return enrich(updated)


@app.post("/api/bugs/{bug_id}/comments", status_code=201)
@app.post("/api/v1/bugs/{bug_id}/comments", status_code=201, include_in_schema=False)
def add_comment(bug_id: str, comment: CommentIn, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    # Author comes from the JWT, never from the client (spoof-proof).
    bug.setdefault("comments", []).append(
        {"author": user.get("name") or user["sub"], "text": comment.text,
         "at": datetime.now(timezone.utc).isoformat()})
    bug["updatedAt"] = datetime.now(timezone.utc).isoformat()
    bug["version"] = bug.get("version", 1) + 1
    return enrich(db.update_bug(bug))


@app.delete("/api/bugs/{bug_id}", status_code=204)
@app.delete("/api/v1/bugs/{bug_id}", status_code=204, include_in_schema=False)
def delete_bug(bug_id: str, user: dict = Depends(current_user)) -> None:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    if user.get("role") not in ("admin", "lead") and bug.get("ownerEmail") != user["sub"]:
        raise HTTPException(403, "Only admins, leads, or the reporter can delete a bug")
    db.delete_bug(bug_id)


class AuthIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=120)


@app.post("/api/auth/register", status_code=201)
def register(payload: AuthIn, request: Request) -> dict:
    _rate_limit(_register_attempts, _client_ip(request), limit=10, window=900)
    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(422, "Valid email required")
    if db.get_user(email):
        raise HTTPException(409, "Account already exists")
    user = {"email": email, "name": payload.name or email.split("@")[0],
            "role": "member", "tokenVersion": 0,
            "passwordHash": hash_password(payload.password)}
    try:
        db.create_user(user)
    except Exception:
        raise HTTPException(409, "Account already exists")
    return {"token": create_token(user["email"], user["role"], token_version=0),
            "email": user["email"], "name": user["name"], "role": user["role"]}


@app.post("/api/auth/login")
def login(payload: AuthIn, request: Request) -> dict:
    key = f"{payload.email.strip().lower()}|{_client_ip(request)}"
    now = time.time()
    attempts = [t for t in _login_attempts.get(key, []) if now - t < 900]
    if len(attempts) >= 10:
        raise HTTPException(429, "Too many login attempts, try again later")
    user = db.get_user(payload.email)
    if not user or not verify_password(payload.password, user["passwordHash"]):
        _login_attempts[key] = attempts + [now]  # only failures count
        raise HTTPException(401, "Invalid email or password")
    _login_attempts.pop(key, None)
    return {"token": create_token(user["email"], user["role"],
                                  token_version=user.get("tokenVersion", 0)),
            "email": user["email"], "name": user["name"], "role": user["role"]}


@app.get("/api/auth/me")
def me(user: dict = Depends(current_user)) -> dict:
    return {"email": user["sub"], "role": user["role"], "name": user["name"]}


@app.post("/api/auth/logout")
def logout(user: dict = Depends(current_user)) -> dict:
    """Revoke every outstanding token for this user."""
    record = db.get_user(user["sub"])
    record["tokenVersion"] = record.get("tokenVersion", 0) + 1
    db.update_user(record)
    return {"status": "logged out"}


@app.get("/api/stats")
@app.get("/api/v1/stats", include_in_schema=False)
def get_stats(user: dict = Depends(current_user)) -> dict:
    return stats(db.list_bugs(limit=None))
