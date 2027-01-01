"""Bug storage: MongoDB when MONGODB_URI is set, else SQLite."""

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(os.environ.get("BUGMARK_DB_PATH", Path(__file__).parent.parent / "bugmark.db"))
MONGODB_URI = os.environ.get("MONGODB_URI", "").strip()
_collection = None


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
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bugs (
            id TEXT PRIMARY KEY, payload TEXT NOT NULL, created_at TEXT NOT NULL)"""
    )
    return conn


def init_db() -> None:
    if using_mongo():
        _mongo().create_index("createdAt"); _mongo().create_index("id", unique=True)
    else:
        with _connect():
            pass


def create_bug(bug: dict) -> dict:
    """Insert a NEW bug. Never overwrites an existing id."""
    if using_mongo():
        doc = dict(bug)
        _mongo().insert_one(doc)
        doc.pop("_id", None)
        return doc
    with _connect() as conn:
        conn.execute("INSERT INTO bugs (id, payload, created_at) VALUES (?, ?, ?)",
                     (bug["id"], json.dumps(bug), bug["createdAt"]))
    return bug


def list_bugs(limit: int = 500) -> list[dict]:
    if using_mongo():
        docs = list(_mongo().find().sort("_id", -1).limit(limit))
        for d in docs:
            d.pop("_id", None)
        return docs
    with _connect() as conn:
        rows = conn.execute("SELECT payload FROM bugs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    return [json.loads(r["payload"]) for r in rows]


def get_bug(bug_id: str) -> dict | None:
    if using_mongo():
        doc = _mongo().find_one({"id": bug_id})
        if doc:
            doc.pop("_id", None)
        return doc
    with _connect() as conn:
        row = conn.execute("SELECT payload FROM bugs WHERE id = ?", (bug_id,)).fetchone()
    return json.loads(row["payload"]) if row else None


def update_bug(bug: dict) -> dict:
    if using_mongo():
        _mongo().replace_one({"id": bug["id"]}, dict(bug), upsert=True)
        return bug
    with _connect() as conn:
        conn.execute("INSERT OR REPLACE INTO bugs (id, payload, created_at) VALUES (?, ?, ?)",
                     (bug["id"], json.dumps(bug), bug["createdAt"]))
    return bug


def delete_bug(bug_id: str) -> bool:
    if using_mongo():
        return _mongo().delete_one({"id": bug_id}).deleted_count > 0
    with _connect() as conn:
        return conn.execute("DELETE FROM bugs WHERE id = ?", (bug_id,)).rowcount > 0


def _users():
    if using_mongo():
        return _mongo().database["users"]
    return None


def create_user(user: dict) -> dict:
    if using_mongo():
        _users().insert_one(dict(user))
        return user
    with _connect() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS users (
            email TEXT PRIMARY KEY, payload TEXT NOT NULL)""")
        conn.execute("INSERT OR REPLACE INTO users (email, payload) VALUES (?, ?)",
                     (user["email"], json.dumps(user)))
    return user


def get_user(email: str) -> dict | None:
    if using_mongo():
        doc = _users().find_one({"email": email})
        if doc:
            doc.pop("_id", None)
        return doc
    with _connect() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS users (
            email TEXT PRIMARY KEY, payload TEXT NOT NULL)""")
        row = conn.execute("SELECT payload FROM users WHERE email = ?", (email,)).fetchone()
    return json.loads(row["payload"]) if row else None
