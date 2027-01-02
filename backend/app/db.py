"""Bug storage: MongoDB when MONGODB_URI is set, else SQLite.

SQLite keeps indexed columns (status/severity/project/workspace/created_at)
next to the JSON payload so filtering/pagination happen in SQL, not by
loading every bug into Python. Schema is created idempotently and older
databases are migrated in place (missing columns are added + backfilled).
"""

import json
import os
import sqlite3
import threading
from pathlib import Path

DB_PATH = Path(os.environ.get("BUGMARK_DB_PATH", Path(__file__).parent.parent / "bugmark.db"))
MONGODB_URI = os.environ.get("MONGODB_URI", "").strip()
_collection = None
_lock = threading.Lock()  # serialize SQLite read-modify-write in-process

_INDEXED = ("status", "severity", "project", "workspace", "tenant_id")


def using_mongo() -> bool:
    return bool(MONGODB_URI)


def _mongo():
    global _collection
    if _collection is None:
        from pymongo import MongoClient
        client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
        _collection = client.get_default_database("bugmark")["bugs"]
    return _collection


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bugs (
            id TEXT PRIMARY KEY, payload TEXT NOT NULL, created_at TEXT NOT NULL,
            status TEXT, severity TEXT, project TEXT, workspace TEXT,
            tenant_id TEXT)""")
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(bugs)")}
    for col in _INDEXED:  # migrate pre-index databases
        if col not in cols:
            conn.execute(f"ALTER TABLE bugs ADD COLUMN {col} TEXT")
    for col in _INDEXED:
        conn.execute(f"CREATE INDEX IF NOT EXISTS idx_bugs_{col} ON bugs({col})")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_bugs_created ON bugs(created_at)")
    conn.execute("""CREATE TABLE IF NOT EXISTS users (
        email TEXT PRIMARY KEY, payload TEXT NOT NULL)""")
    return conn


def init_db() -> None:
    if using_mongo():
        for field in ("createdAt", "status", "severity", "project", "workspace",
                      "tenantId", "ownerEmail", "assigneeEmail"):
            _mongo().create_index(field)
        _mongo().create_index("id", unique=True)
        _mongo().database["users"].create_index("email", unique=True)
    else:
        with _connect() as conn:  # backfill indexed columns for old rows
            rows = conn.execute(
                "SELECT id, payload FROM bugs"
                " WHERE status IS NULL OR tenant_id IS NULL").fetchall()
            for row in rows:
                bug = json.loads(row["payload"])
                conn.execute(
                    "UPDATE bugs SET status=?, severity=?, project=?, workspace=?,"
                    " tenant_id=? WHERE id=?",
                    (bug.get("status"), bug.get("severity"), bug.get("project"),
                     bug.get("workspace", "Default"), bug.get("tenantId"), row["id"]))


def _row_values(bug: dict) -> tuple:
    return (bug["id"], json.dumps(bug), bug["createdAt"], bug.get("status"),
            bug.get("severity"), bug.get("project"), bug.get("workspace", "Default"),
            bug.get("tenantId"))


def create_bug(bug: dict) -> dict:
    """Insert a NEW bug. Raises sqlite3.IntegrityError / DuplicateKeyError on
    id collision so the caller can retry with a fresh id."""
    if using_mongo():
        doc = dict(bug)
        _mongo().insert_one(doc)
        doc.pop("_id", None)
        return doc
    with _lock, _connect() as conn:
        conn.execute(
            "INSERT INTO bugs (id, payload, created_at, status, severity, project,"
            " workspace, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", _row_values(bug))
    return bug


def list_bugs(limit: int | None = None, offset: int = 0,
              status: str = "", severity: str = "", project: str = "",
              workspace: str = "", tenant_id: str = "",
              owner_email: str = "", assignee_email: str = "") -> list[dict]:
    """Filtered, paginated listing. limit=None returns everything (stats).

    The tenant/owner/assignee arguments are the visibility scope: when
    any of them is given, a bug must match at least one to be returned.
    Filtering happens in the query, not after pagination.
    """
    filters = {k: v for k, v in (("status", status), ("severity", severity),
                                 ("project", project), ("workspace", workspace)) if v}
    scope = [(k, v) for k, v in (("tenantId", tenant_id),
                                 ("ownerEmail", owner_email),
                                 ("assigneeEmail", assignee_email)) if v]
    if using_mongo():
        query = dict(filters)
        if scope:
            query["$or"] = [{k: v} for k, v in scope]
        cursor = _mongo().find(query).sort("createdAt", -1).skip(offset)
        if limit is not None:
            cursor = cursor.limit(limit)
        docs = list(cursor)
        for d in docs:
            d.pop("_id", None)
        return docs
    clauses = [f"{k} = ?" for k in filters]
    params: list = list(filters.values())
    if scope:
        column = {"tenantId": "tenant_id",
                  "ownerEmail": "json_extract(payload, '$.ownerEmail')",
                  "assigneeEmail": "json_extract(payload, '$.assigneeEmail')"}
        clauses.append("(" + " OR ".join(f"{column[k]} = ?" for k, _ in scope) + ")")
        params += [v for _, v in scope]
    where = " AND ".join(clauses)
    sql = "SELECT payload FROM bugs" + (f" WHERE {where}" if where else "") \
        + " ORDER BY created_at DESC"
    if limit is not None:
        sql += " LIMIT ? OFFSET ?"
        params += [limit, offset]
    with _connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [json.loads(r["payload"]) for r in rows]


def count_bugs(status: str = "", severity: str = "", project: str = "",
               workspace: str = "") -> int:
    filters = {k: v for k, v in (("status", status), ("severity", severity),
                                 ("project", project), ("workspace", workspace)) if v}
    if using_mongo():
        return _mongo().count_documents(filters)
    where = " AND ".join(f"{k} = ?" for k in filters)
    sql = "SELECT COUNT(*) AS n FROM bugs" + (f" WHERE {where}" if where else "")
    with _connect() as conn:
        return conn.execute(sql, list(filters.values())).fetchone()["n"]


def get_bug(bug_id: str) -> dict | None:
    if using_mongo():
        doc = _mongo().find_one({"id": bug_id})
        if doc:
            doc.pop("_id", None)
        return doc
    with _connect() as conn:
        row = conn.execute("SELECT payload FROM bugs WHERE id = ?", (bug_id,)).fetchone()
    return json.loads(row["payload"]) if row else None


def update_bug(bug: dict, expected_version: int | None = None) -> dict | None:
    """Optimistic-concurrency update. Returns None on version conflict."""
    if using_mongo():
        query = {"id": bug["id"]}
        if expected_version is not None:
            query["version"] = expected_version
        result = _mongo().replace_one(query, dict(bug))
        return bug if result.matched_count else None
    with _lock, _connect() as conn:
        if expected_version is not None:
            row = conn.execute("SELECT payload FROM bugs WHERE id = ?",
                               (bug["id"],)).fetchone()
            if not row or json.loads(row["payload"]).get("version", 1) != expected_version:
                return None
        conn.execute(
            "INSERT OR REPLACE INTO bugs"
            " (id, payload, created_at, status, severity, project, workspace, tenant_id)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?)", _row_values(bug))
    return bug


def delete_bug(bug_id: str) -> bool:
    if using_mongo():
        return _mongo().delete_one({"id": bug_id}).deleted_count > 0
    with _lock, _connect() as conn:
        return conn.execute("DELETE FROM bugs WHERE id = ?", (bug_id,)).rowcount > 0


def _users():
    return _mongo().database["users"] if using_mongo() else None


def _norm(email: str) -> str:
    return email.strip().lower()


def create_user(user: dict) -> dict:
    user = {**user, "email": _norm(user["email"])}
    if using_mongo():
        _users().insert_one(dict(user))
        return user
    with _lock, _connect() as conn:
        conn.execute("INSERT INTO users (email, payload) VALUES (?, ?)",
                     (user["email"], json.dumps(user)))
    return user


def update_user(user: dict) -> dict:
    user = {**user, "email": _norm(user["email"])}
    if using_mongo():
        _users().replace_one({"email": user["email"]}, dict(user), upsert=True)
        return user
    with _lock, _connect() as conn:
        conn.execute("INSERT OR REPLACE INTO users (email, payload) VALUES (?, ?)",
                     (user["email"], json.dumps(user)))
    return user


def get_user(email: str) -> dict | None:
    email = _norm(email)
    if using_mongo():
        doc = _users().find_one({"email": email})
        if doc:
            doc.pop("_id", None)
        return doc
    with _connect() as conn:
        row = conn.execute("SELECT payload FROM users WHERE email = ?", (email,)).fetchone()
    return json.loads(row["payload"]) if row else None
