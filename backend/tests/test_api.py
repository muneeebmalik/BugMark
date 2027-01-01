import os
import tempfile

os.environ["BUGMARK_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

client = TestClient(app)


def _auth_headers(email="tester@example.pk"):
    reg = client.post("/api/auth/register", json={
        "email": email, "password": "secret123", "name": "Tester"})
    if reg.status_code == 409:
        reg = client.post("/api/auth/login", json={
            "email": email, "password": "secret123"})
    return {"Authorization": f"Bearer {reg.json()['token']}"}


AUTH = None  # set lazily; registration needs the app DB ready


def auth():
    global AUTH
    if AUTH is None:
        AUTH = _auth_headers()
    return AUTH


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_bug_lifecycle():
    created = client.post("/api/bugs", json={
        "title": "Login page crashes on submit", "severity": "Critical",
        "priority": "P0", "project": "Web App", "assignee": "Ali",
    })
    assert created.status_code == 201
    bug = created.json()
    assert bug["id"].startswith("BUG-")
    assert bug["urgency"] > 50

    commented = client.post(f"/api/bugs/{bug['id']}/comments",
                            json={"author": "Ali", "text": "Reproduced."},
                            headers=auth())
    assert commented.status_code == 201
    assert len(commented.json()["comments"]) == 1

    resolved = client.patch(f"/api/bugs/{bug['id']}", json={"status": "Resolved"}, headers=auth())
    assert resolved.json()["resolvedAt"] is not None
    assert resolved.json()["urgency"] == 0

    assert client.delete(f"/api/bugs/{bug['id']}", headers=auth()).status_code == 204
    assert client.get(f"/api/bugs/{bug['id']}", headers=auth()).status_code == 404


def test_duplicate_detection_and_stats():
    client.post("/api/bugs", json={"title": "Checkout payment timeout error",
                                   "severity": "High", "project": "Web App"})
    second = client.post("/api/bugs", json={"title": "Payment timeout at checkout",
                                            "severity": "High", "project": "Web App"})
    dupes = second.json()["possibleDuplicates"]
    assert len(dupes) >= 1

    data = client.get("/api/stats", headers=auth()).json()
    assert data["total"] >= 2
    assert data["bySeverity"]["High"] >= 2

    listed = client.get("/api/bugs", params={"severity": "High"}, headers=auth()).json()
    assert all(b["severity"] == "High" for b in listed)


def test_validation():
    assert client.post("/api/bugs", json={"title": ""}).status_code == 422
    bad = client.post("/api/bugs", json={"title": "X", "severity": "Banana"})
    assert bad.status_code == 422


def test_auth_flow():
    reg = client.post("/api/auth/register", json={
        "email": "muneeb@example.pk", "password": "secret123", "name": "Muneeb"})
    assert reg.status_code == 201
    token = reg.json()["token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == "muneeb@example.pk"
    bad = client.post("/api/auth/login", json={
        "email": "muneeb@example.pk", "password": "wrong-pass"})
    assert bad.status_code == 401


def test_extension_report_lands_in_inbox():
    created = client.post("/api/bugs", json={
        "title": "Checkout crashes", "priority": "high",
        "pageUrl": "https://shop.example.pk/checkout",
        "screenshot": "data:image/png;base64,abc",
        "networkLogs": [{"method": "POST", "url": "https://api.example.pk/pay", "statusCode": 500},
                        {"method": "POST", "url": "https://api.example.pk/pay", "statusCode": 502}],
        "consoleLogs": [{"level": "error", "message": "x is undefined"}],
    })
    assert created.status_code == 201
    bug = created.json()
    assert bug["status"] == "Inbox"
    assert bug["priority"] == "P1"
    assert bug["suggestedSeverity"] == "Critical"
    assert bug["rootCauseHints"]


def test_reads_and_writes_require_auth():
    created = client.post("/api/bugs", json={"title": "Guest report still works"})
    assert created.status_code == 201  # guest/extension create path stays open
    bug_id = created.json()["id"]
    assert client.get("/api/bugs").status_code == 401
    assert client.get(f"/api/bugs/{bug_id}").status_code == 401
    assert client.patch(f"/api/bugs/{bug_id}", json={"status": "Closed"}).status_code == 401
    assert client.delete(f"/api/bugs/{bug_id}").status_code == 401
    assert client.get("/api/stats").status_code == 401
    bad = {"Authorization": "Bearer not-a-token"}
    assert client.get("/api/bugs", headers=bad).status_code == 401


def test_payload_caps_and_screenshot_scheme():
    assert client.post("/api/bugs", json={
        "title": "x", "screenshot": "javascript:alert(1)"}).status_code == 422
    assert client.post("/api/bugs", json={
        "title": "x", "description": "y" * 10_001}).status_code == 422
    assert client.post("/api/bugs", json={
        "title": "x", "networkLogs": [{}] * 101}).status_code == 422


def test_bug_ids_are_unique():
    ids = {client.post("/api/bugs", json={"title": f"Unique {i}"}).json()["id"]
           for i in range(5)}
    assert len(ids) == 5
