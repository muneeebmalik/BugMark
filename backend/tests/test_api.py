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
    }, headers=auth())  # authenticated create => owner can delete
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


def test_authz_and_validation_hardening():
    guest = client.post("/api/bugs", json={"title": "Guest owned bug"}).json()
    # member cannot delete someone else's (guest) bug
    assert client.delete(f"/api/bugs/{guest['id']}", headers=auth()).status_code == 403
    # javascript: pageUrl rejected, token in URL redacted
    assert client.post("/api/bugs", json={
        "title": "x", "pageUrl": "javascript:alert(1)"}).status_code == 422
    made = client.post("/api/bugs", json={
        "title": "Redaction check",
        "pageUrl": "https://shop.pk/cb?token=supersecretvalue",
        "networkLogs": [{"method": "GET", "url": "https://api.pk/x?api_key=abc123",
                         "statusCode": 200, "authorization": "Bearer nope"}]},
        headers=auth()).json()
    assert "supersecretvalue" not in made["pageUrl"]
    assert "abc123" not in made["networkLogs"][0]["url"]
    assert "authorization" not in made["networkLogs"][0]
    # comment author comes from JWT, not client
    commented = client.post(f"/api/bugs/{made['id']}/comments",
                            json={"author": "Fake Admin", "text": "hi"},
                            headers=auth()).json()
    assert commented["comments"][-1]["author"] != "Fake Admin"
    # optimistic concurrency: stale version conflicts
    assert client.patch(f"/api/bugs/{made['id']}",
                        json={"status": "Open", "version": 999},
                        headers=auth()).status_code == 409
    # pagination + summary payload (no screenshot in list)
    listed = client.get("/api/bugs", params={"limit": 2, "offset": 0},
                        headers=auth()).json()
    assert len(listed) <= 2
    assert all("screenshot" not in b for b in listed)
    # security headers + health does not leak db type
    health = client.get("/health")
    assert "database" not in health.json()
    assert health.headers.get("x-content-type-options") == "nosniff"
    # email normalization: case-variant duplicate rejected
    assert client.post("/api/auth/register", json={
        "email": "TESTER@example.pk", "password": "secret123"}).status_code == 409


def test_relational_ids_integrity_and_guest_honeypot():
    made = client.post("/api/bugs", json={
        "title": "Android crash", "project": "Android App"}).json()
    assert made["workspace"] == "Mobile App"
    assert made["workspaceId"] == "mobile-app"
    assert made["projectId"] == "android-app"
    assert made["trackingId"] == made["id"]
    # known project in wrong workspace rejected
    assert client.post("/api/bugs", json={
        "title": "x", "project": "Android App",
        "workspace": "E-commerce"}).status_code == 422
    # honeypot: bot gets fake success, nothing stored
    before = client.get("/api/stats", headers=auth()).json()["total"]
    bot = client.post("/api/bugs", json={
        "title": "spam", "website": "http://spam.example"})
    assert bot.status_code == 201
    assert client.get("/api/stats", headers=auth()).json()["total"] == before
