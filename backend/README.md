# BugMark Backend

FastAPI backend with MongoDB (Atlas) or SQLite storage. The frontend works
fully without it; the backend adds persistent bugs and a REST API.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Service status |
| POST | `/api/bugs` | Report a bug (returns possible duplicates) |
| GET | `/api/bugs` | List bugs, filter by status/severity/project, urgency-sorted |
| GET | `/api/bugs/{id}` | Get one bug |
| PATCH | `/api/bugs/{id}` | Update status, assignee, severity… |
| POST | `/api/bugs/{id}/comments` | Add a comment |
| DELETE | `/api/bugs/{id}` | Delete a bug |
| GET | `/api/stats` | Dashboard statistics |

## Run

Port 8001 keeps the backend clear of the dashboard, which serves on
8000, so both can run side by side.

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

Set `MONGODB_URI` for MongoDB Atlas; otherwise SQLite is used.
Tests: `pip install -r requirements-dev.txt && pytest`

## Accounts and tenants

Guest reports land in the team inbox. Reading or changing bugs needs an
account, and an account only sees its own tenant's bugs (plus bugs
assigned to its email). Set `BUGMARK_INVITE_CODE` and share it with the
team: registering with the code joins the team tenant. In production
registration is closed without an invite code, unless
`BUGMARK_ALLOW_REGISTRATION=true` is set on purpose. The Docker image
runs in production mode, so it needs a real `BUGMARK_SECRET` (32+
characters) and will refuse to start without one.
