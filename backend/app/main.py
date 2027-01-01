"""BugMark API — bug reporting + project management.

Run: uvicorn app.main:app --reload --port 8000   Docs: /docs
"""

import itertools
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import db
from .auth import create_token, hash_password, verify_password, verify_token
from .engine import (PRIORITIES, SEVERITIES, STATUSES, enrich,
                     find_duplicates, root_cause_hints, stats,
                     suggest_severity)

_counter = itertools.count(1001)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="BugMark API",
              description="Web bug reporting tool with project management.",
              version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"],
                   allow_methods=["*"], allow_headers=["*"])


class BugIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str = ""
    steps: str = ""
    project: str = "General"
    reporter: str = "Muneeb Asif"
    assignee: str = "Unassigned"
    severity: str = "Medium"
    priority: str = "P2"
    status: str = "Open"
    tags: list[str] = []
    pageUrl: str = ""
    pageTitle: str = ""
    screenshot: str | None = None
    networkLogs: list[dict] = []
    consoleLogs: list[dict] = []
    environment: dict | None = None
    element: dict | None = None
    videoDataUrl: str | None = None


class BugPatch(BaseModel):
    title: str | None = None
    description: str | None = None
    assignee: str | None = None
    severity: str | None = None
    priority: str | None = None
    status: str | None = None
    tags: list[str] | None = None


class CommentIn(BaseModel):
    author: str = "Muneeb Asif"
    text: str = Field(min_length=1, max_length=2000)


def _validate(bug: dict) -> None:
    if bug["severity"] not in SEVERITIES:
        raise HTTPException(422, f"severity must be one of {SEVERITIES}")
    if bug["priority"] not in PRIORITIES:
        raise HTTPException(422, f"priority must be one of {PRIORITIES}")
    if bug["status"] not in STATUSES:
        raise HTTPException(422, f"status must be one of {STATUSES}")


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
    bug = {**data, "id": f"BUG-{next(_counter)}",
           "comments": [], "createdAt": now, "updatedAt": now, "resolvedAt": None}
    _validate(bug)
    duplicates = find_duplicates(bug, db.list_bugs())
    created = db.create_bug(bug)
    return {**enrich(created), "suggestedSeverity": suggest_severity(created),
            "rootCauseHints": root_cause_hints(created),
            "possibleDuplicates": [{"id": d["bug"]["id"], "title": d["bug"]["title"],
                                    "score": d["score"]} for d in duplicates]}


@app.get("/api/bugs")
def list_bugs(status: str = "", severity: str = "", project: str = "") -> list[dict]:
    bugs = db.list_bugs()
    if status:
        bugs = [b for b in bugs if b["status"] == status]
    if severity:
        bugs = [b for b in bugs if b["severity"] == severity]
    if project:
        bugs = [b for b in bugs if b["project"] == project]
    return sorted((enrich(b) for b in bugs), key=lambda b: b["urgency"], reverse=True)


@app.get("/api/bugs/{bug_id}")
def get_bug(bug_id: str) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    return enrich(bug)


@app.patch("/api/bugs/{bug_id}")
def patch_bug(bug_id: str, patch: BugPatch) -> dict:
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
def add_comment(bug_id: str, comment: CommentIn) -> dict:
    bug = db.get_bug(bug_id)
    if not bug:
        raise HTTPException(404, "Bug not found")
    bug.setdefault("comments", []).append(
        {**comment.model_dump(), "at": datetime.now(timezone.utc).isoformat()})
    bug["updatedAt"] = datetime.now(timezone.utc).isoformat()
    return enrich(db.update_bug(bug))


@app.delete("/api/bugs/{bug_id}", status_code=204)
def delete_bug(bug_id: str) -> None:
    if not db.delete_bug(bug_id):
        raise HTTPException(404, "Bug not found")


class AuthIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=6, max_length=200)
    name: str = ""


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
def login(payload: AuthIn) -> dict:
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
def get_stats() -> dict:
    return stats(db.list_bugs())
