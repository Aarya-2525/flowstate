"""
AI Router — Handles local AI inference queries.
"""

from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional
from services.ai_engine import query_local_ai

router = APIRouter()


class AIQuery(BaseModel):
    prompt: str
    context: Optional[dict] = None


@router.post("/query")
async def ai_query(data: AIQuery):
    """Send a query to the local AI engine."""
    result = await query_local_ai(data.prompt, data.context)
    return result
