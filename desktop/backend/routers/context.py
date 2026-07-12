"""
Context Router — Handles active context monitoring requests.
"""

from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional
from services.context_engine import get_current_context, update_context

router = APIRouter()


class ContextUpdate(BaseModel):
    app_name: str
    window_title: str
    text_snippet: str
    session_id: Optional[str] = None


@router.get("/current")
async def current_context():
    """Get the current active context."""
    ctx = await get_current_context()
    return {"context": ctx}


@router.post("/update")
async def post_context(data: ContextUpdate):
    """Update context from external source."""
    result = await update_context(data.dict())
    return {"status": "updated", "context_id": result}
