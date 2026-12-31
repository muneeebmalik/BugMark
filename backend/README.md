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

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Set `MONGODB_URI` for MongoDB Atlas; otherwise SQLite is used.
Tests: `pip install -r requirements-dev.txt && pytest`
