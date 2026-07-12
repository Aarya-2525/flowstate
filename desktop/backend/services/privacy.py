"""
Privacy Service — Encryption, permission management, audit logging.
All data stays local. Zero-cloud by default.
"""

import os
from datetime import datetime
from services.storage import get_db


async def log_audit(action: str, details: str = ""):
    """Log an action to the audit trail."""
    async with await get_db() as db:
        await db.execute(
            "INSERT INTO audit_log (action, details) VALUES (?, ?)",
            (action, details)
        )
        await db.commit()


async def check_app_permission(app_name: str) -> bool:
    """Check if an app is permitted for context monitoring."""
    async with await get_db() as db:
        cursor = await db.execute(
            "SELECT allowed FROM permissions WHERE app_name = ?",
            (app_name,)
        )
        row = await cursor.fetchone()
        # Default: allow unless explicitly blocked
        return row[0] if row else True


async def set_app_permission(app_name: str, allowed: bool):
    """Set permission for an app."""
    async with await get_db() as db:
        await db.execute(
            "INSERT INTO permissions (app_name, allowed) VALUES (?, ?) "
            "ON CONFLICT(app_name) DO UPDATE SET allowed=excluded.allowed",
            (app_name, int(allowed))
        )
        await db.commit()
    await log_audit("permission_change", f"{app_name}: {'allowed' if allowed else 'blocked'}")


async def get_audit_log(limit: int = 100):
    """Retrieve recent audit entries."""
    async with await get_db() as db:
        cursor = await db.execute(
            "SELECT id, action, details, created_at FROM audit_log ORDER BY created_at DESC LIMIT ?",
            (limit,)
        )
        rows = await cursor.fetchall()
        return [{"id": r[0], "action": r[1], "details": r[2], "created_at": r[3]} for r in rows]
