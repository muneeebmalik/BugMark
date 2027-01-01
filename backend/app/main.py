"""BugMark API — bug reporting + project management.

Run: uvicorn app.main:app --reload --port 8000   Docs: /docs
"""

import json
import os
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
                     find_duplicates, root_cause_hints, stats,
                     suggest_severity)

# Payload caps: extension screenshots/videos are data URLs, so cap generously
# but finitely — an unbounded string is a memory/DoS vector.
MAX_SCREENSHOT_CHARS = 2_000_000      # ~1.5 MB image
MAX_VIDEO_CHARS = 8_000_000           # ~6 MB webm
MAX_LOG_ENTRIES = 100
MAX_JSON_CHARS = 20_000               # environment / element blobs

# Simple in-memory login throttle (per email+IP). For multi-instance prod use
# a shared store / reverse-proxy rate limit instead.
_login_attempts: dict[str, list[float]] = {}


def _new_bug_id() -> str:
    """Collision-resistant id; a restart can never reissue an existing one."""
    return "BUG-" + secrets.token_hex(4).upper()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="BugMark API",
              description="Web bug reporting tool with project management.",
              version="0.1.0", lifespan=lifespan)
_cors = [o.strip() for o in os.environ.get(
    "BUGMARK_CORS_ORIGINS",
    "https://muneeebmalik.github.io,http://localhost:8000,"
    "http://127.0.0.1:8000,http://localhost:5500,http://127.0.0.1:5500",
).split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_cors,
                   allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type"])


class BugIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=10_000)
    steps: str = Field(default="", max_length=10_000)
    project: str = Field(default="General", max_length=120)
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


class CommentIn(BaseModel):
    author: str = Field(default="Muneeb Asif", max_length=120)
    text: str = Field(min_length=1, max_length=2000)


def _validate(bug: dict) -> None:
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
    return claims


def require_role(*roles: str):
    def _check(user: dict = Depends(current_user)) -> dict:
        if user.get("role") not in roles:
            raise HTTPException(403, "Insufficient role for this action")
        return user
    return _check


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "bugmark-api", "version": app.version,
            "database": "mongodb" if db.using_mongo() else "sqlite"}


@app.post("/api/bugs", status_code=201)
def create_bug(payload: BugIn) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    data = payload.model_dump()
    priority_words = {"critical": "P0", "high": "P1", "medium": "P2", "low": "P3"}
    data["priority"] = priority_words.get(str(data["priority"]).lower(), data["priority"])
    if data["status"] == "Open" and data.get("screenshot"):
        data["status"] = "Inbox"  # extension reports land in triage
    bug = {**data, "id": _new_bug_id(),
           "comments": [], "createdAt": now, "updatedAt": now, "resolvedAt": None}
    _validate(bug)
    duplicates = find_duplicates(bug, db.list_bugs())
    created = db.create_bug(bug)
    return {**enrich(created), "suggestedSeverity": suggest_severity(created),
            "rootCauseHints": root_cause_hints(created),
            "possibleDuplicates": [{"id": d["bug"]["id"], "title": d["bug"]["title"],
                                    "score": d["score"]} for d in duplicates]}


@app.get("/api/bugs")
def list_bugs(status: str = "", severity: str = "", project: str = "",
              user: dict = Depends(current_user)) -> list[dict]:
    bugs = db.list_bugs()
    if status:
        bugs = [b for b in bugs if b["status"] == status]
    if severity:
        bugs = [b for b in bugs if b["severity"] == severity]
    if project:
        bugs = [b for b in bugs if b["project"] == project]
    return sorted((enrich(b) for b in bugs), key=lambda b: b["urgency"], reverse=True)


@app.get("/api/bugs/{bug_id}")
def get_bug(bug_id: str, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    return enrich(bug)


@app.patch("/api/bugs/{bug_id}")
def patch_bug(bug_id: str, patch: BugPatch, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    updates = patch.model_dump(exclude_none=True)
    bug.update(updates)
    _validate(bug)
    now = datetime.now(timezone.utc).isoformat()
    bug["updatedAt"] = now
    if bug["status"] in ("Resolved", "Closed") and not bug.get("resolvedAt"):
        bug["resolvedAt"] = now
    if bug["status"] not in ("Resolved", "Closed"):
        bug["resolvedAt"] = None
    return enrich(db.update_bug(bug))


@app.post("/api/bugs/{bug_id}/comments", status_code=201)
def add_comment(bug_id: str, comment: CommentIn, user: dict = Depends(current_user)) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    bug.setdefault("comments", []).append(
        {**comment.model_dump(), "at": datetime.now(timezone.utc).isoformat()})
    bug["updatedAt"] = datetime.now(timezone.utc).isoformat()
    return enrich(db.update_bug(bug))


@app.delete("/api/bugs/{bug_id}", status_code=204)
def delete_bug(bug_id: str, user: dict = Depends(require_role("admin", "lead", "member"))) -> None:
    if not db.delete_bug(bug_id):
        raise HTTPException(404, "Bug not found")


class AuthIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=120)


@app.post("/api/auth/register", status_code=201)
def register(payload: AuthIn) -> dict:
    if db.get_user(payload.email):
        raise HTTPException(409, "Account already exists")
    user = {"email": payload.email, "name": payload.name or payload.email.split("@")[0],
            "role": "member", "passwordHash": hash_password(payload.password)}
    db.create_user(user)
    return {"token": create_token(user["email"], user["role"]),
            "email": user["email"], "name": user["name"], "role": user["role"]}


@app.post("/api/auth/login")
def login(payload: AuthIn, request: Request) -> dict:
    key = f"{payload.email.lower()}|{request.client.host if request.client else ''}"
    now = time.time()
    attempts = [t for t in _login_attempts.get(key, []) if now - t < 900]
    if len(attempts) >= 10:
        raise HTTPException(429, "Too many login attempts, try again later")
    _login_attempts[key] = attempts + [now]
    user = db.get_user(payload.email)
    if not user or not verify_password(payload.password, user["passwordHash"]):
        raise HTTPException(401, "Invalid email or password")
    return {"token": create_token(user["email"], user["role"]),
            "email": user["email"], "name": user["name"], "role": user["role"]}


@app.get("/api/auth/me")
def me(authorization: str = Header(default="")) -> dict:
    claims = verify_token(authorization.removeprefix("Bearer ").strip())
    if not claims:
        raise HTTPException(401, "Invalid or expired token")
    return {"email": claims["sub"], "role": claims["role"]}


@app.get("/api/stats")
def get_stats(user: dict = Depends(current_user)) -> dict:
    return stats(db.list_bugs())
