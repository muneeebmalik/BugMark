"""BugMark API request schemas and payload sanitisation.

Kept separate from route handlers so validation rules can be reviewed and
tested without the HTTP layer.
"""

import json
import re

from pydantic import BaseModel, Field, field_validator, model_validator

# Payload caps: extension screenshots/videos are data URLs, so cap generously
# but finitely — an unbounded string is a memory/DoS vector.
MAX_SCREENSHOT_CHARS = 2_000_000      # ~1.5 MB image
MAX_VIDEO_CHARS = 8_000_000           # ~6 MB webm
MAX_LOG_ENTRIES = 100
MAX_JSON_CHARS = 20_000               # environment / element blobs


_KEYS = (r"access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|"
         r"api[_-]?key|client[_-]?secret|password|passwd|pwd|secret|token|"
         r"authorization|cookie|session(?:id)?|private[_-]?key")

# Keep these patterns in step with extension/privacy.js. The old single
# regex turned "Authorization: Bearer abc123" into "Authorization:
# [redacted] abc123" (it ate the word Bearer and left the token), and it
# missed JSON bodies, URL userinfo and OAuth code params entirely.
_REDACT_RULES = [
    (re.compile(r"(?i)\b(authorization\s*[:=]\s*)(?:bearer|basic|token)?\s*[^\s,;]+"),
     r"\1[redacted]"),
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}"),
     r"\1 [redacted]"),
    (re.compile(r"(?i)\b((?:set-)?cookie\s*[:=]\s*)[^\r\n]+"),
     r"\1[redacted]"),
    (re.compile(r"(?i)(\b[a-z][a-z0-9+.-]*://)[^/@\s:]+:[^/@\s]+@"),
     r"\1[redacted]@"),
    (re.compile(r"(?i)([?&](?:code|access_token|refresh_token|id_token|token|"
                r"api_key|apikey|key|secret|password|auth|signature|sig|"
                r"x-amz-signature)=)[^&#\s]+"),
     r"\1[redacted]"),
    (re.compile(rf"""(?i)(["']?(?:{_KEYS})["']?\s*:\s*)(["'])[^"']*\2"""),
     r"\1\2[redacted]\2"),
    (re.compile(rf"""(?i)\b((?:{_KEYS})\s*[:=]\s*)(["']?)[^\s&;,\]"']+\2"""),
     r"\1\2[redacted]\2"),
    # Space separated, only for keys that are rarely plain nouns, so a
    # log line like "token count is 3" survives.
    (re.compile(r"""(?i)\b((?:password|passwd|pwd|secret|api[_-]?key|"""
                r"""client[_-]?secret)\s+)(["']?)[^\s&;,\]"']+\2"""),
     r"\1\2[redacted]\2"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
     "[redacted]"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b"), "[redacted]"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), "[redacted]"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b"), "[redacted]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[redacted]"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b"), "[redacted]"),
]


def redact(text: str) -> str:
    """Strip credentials/tokens out of URLs and log lines before storage."""
    out = str(text)
    for pattern, replacement in _REDACT_RULES:
        out = pattern.sub(replacement, out)
    return out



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
    reporter: str = Field(default="Guest", max_length=120)
    assignee: str = Field(default="Unassigned", max_length=120)
    # Identity is the email, never the display name. The server fills
    # reporterEmail from the JWT and ignores whatever the client sends.
    assigneeEmail: str = Field(default="", max_length=200)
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

    @field_validator("title", "description", "steps", "pageTitle")
    @classmethod
    def _redact_text(cls, v: str) -> str:
        # People paste tokens into bug reports. Clean before storage,
        # not just in URLs and logs.
        return redact(v)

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
        return redact(v)

    @field_validator("networkLogs", "consoleLogs")
    @classmethod
    def _sanitize_logs(cls, v: list[dict]) -> list[dict]:
        clean = []
        for entry in v:
            item = {}
            for key in ("method", "url", "statusCode", "level", "message", "at"):
                if key in entry:
                    val = entry[key]
                    item[key] = redact(str(val))[:500] if isinstance(val, str) else val
            clean.append(item)
        return clean

    @field_validator("environment", "element")
    @classmethod
    def _sanitize_blob(cls, v: dict | None) -> dict | None:
        if not v:
            return v
        allowed = {"userAgent", "language", "platform", "screen", "capturedAt",
                   "tag", "id", "classes", "text", "selector"}
        clean = {k: redact(str(val))[:300] for k, val in v.items() if k in allowed}
        # An older extension copied form values into element.text. A form
        # field's text is never stored, whatever the client sent.
        if str(clean.get("tag", "")).lower() in ("input", "textarea", "select"):
            clean["text"] = "[form field]"
        return clean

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
    assigneeEmail: str | None = Field(default=None, max_length=200)
    severity: str | None = Field(default=None, max_length=20)
    priority: str | None = Field(default=None, max_length=20)
    status: str | None = Field(default=None, max_length=30)
    tags: list[str] | None = Field(default=None, max_length=20)
    workspace: str | None = Field(default=None, max_length=120)
    workspaceId: str | None = Field(default=None, max_length=120)
    project: str | None = Field(default=None, max_length=120)
    projectId: str | None = Field(default=None, max_length=120)
    version: int | None = None  # optimistic-concurrency check

    @field_validator("title", "description")
    @classmethod
    def _redact_text(cls, v: str | None) -> str | None:
        return redact(v) if v is not None else v


class CommentIn(BaseModel):
    # Ignored by the server, which takes the author from the JWT.
    author: str = Field(default="", max_length=120)
    text: str = Field(min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def _redact_text(cls, v: str) -> str:
        return redact(v)



class AuthIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)
    name: str = Field(default="", max_length=120)
    inviteCode: str = Field(default="", max_length=200)

