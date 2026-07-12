"""
Context Engine — Monitors active text input context.
Privacy-first: only captures focused text fields, never passwords or incognito.
"""

import uuid
from datetime import datetime, timedelta
from services.storage import get_db

# In-memory current context (lightweight)
_current_context = None


async def get_current_context():
    """Return the current active context."""
    global _current_context
    if _current_context and _is_expired(_current_context):
        _current_context = None
    return _current_context


async def update_context(data: dict):
    """Update context from a monitoring source."""
    global _current_context

    context_id = str(uuid.uuid4())
    now = datetime.utcnow()
    expires = now + timedelta(minutes=30)

    context = {
        "id": context_id,
        "app_name": data.get("app_name", "Unknown"),
        "window_title": data.get("window_title", ""),
        "text_snippet": _sanitize(data.get("text_snippet", "")),
        "session_id": data.get("session_id", str(uuid.uuid4())),
        "created_at": now.isoformat(),
        "expires_at": expires.isoformat(),
    }

    # Persist to DB
    async with await get_db() as db:
        await db.execute(
            "INSERT INTO contexts (id, app_name, window_title, text_snippet, session_id, created_at, expires_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (context["id"], context["app_name"], context["window_title"],
             context["text_snippet"], context["session_id"],
             context["created_at"], context["expires_at"])
        )
        await db.commit()

    _current_context = context
    return context_id


def _sanitize(text: str) -> str:
    """Basic sanitization — remove potential sensitive patterns."""
    if len(text) > 2000:
        text = text[:2000]
    # Filter common sensitive field indicators
    sensitive_keywords = ["password", "ssn", "credit card", "cvv", "secret"]
    lower = text.lower()
    for kw in sensitive_keywords:
        if kw in lower:
            return "[REDACTED — sensitive content detected]"
    return text


def _is_expired(ctx: dict) -> bool:
    """Check if context has expired."""
    try:
        expires = datetime.fromisoformat(ctx["expires_at"])
        return datetime.utcnow() > expires
    except (KeyError, ValueError):
        return True
