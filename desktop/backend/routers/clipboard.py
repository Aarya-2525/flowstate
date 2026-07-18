"""
Clipboard Router — persistent clipboard history with semantic search.

POST   /api/clipboard/add     {content, source_app} → store + embed
GET    /api/clipboard/history ?limit=50             → recent clips
POST   /api/clipboard/search  {query, limit}        → semantic search
DELETE /api/clipboard/cleanup ?max_age_minutes=30   → purge old clips
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from services.storage import save_clip, get_clips, cleanup_old_clips
from services.vector_store import add_clip, remove_clips, search_clips

router = APIRouter()


class ClipAdd(BaseModel):
    content: str
    source_app: str = ""


class ClipSearch(BaseModel):
    query: str
    limit: int = 8


@router.post("/add")
async def clip_add(req: ClipAdd):
    content = req.content.strip()
    if not content:
        raise HTTPException(400, "Empty clipboard content")
    clip_id = await save_clip(content, req.source_app)
    if clip_id:  # empty id = duplicate of last clip, skip embedding
        await add_clip(clip_id, content)
    return {"id": clip_id, "stored": bool(clip_id)}


@router.get("/history")
async def clip_history(limit: int = 50):
    return {"clips": await get_clips(limit)}


@router.post("/search")
async def clip_search(req: ClipSearch):
    if not req.query.strip():
        raise HTTPException(400, "Empty query")
    return {"query": req.query, "results": await search_clips(req.query, req.limit)}


@router.delete("/cleanup")
async def clip_cleanup(max_age_minutes: int = 30):
    deleted_ids = await cleanup_old_clips(max_age_minutes)
    await remove_clips(deleted_ids)
    return {"deleted": len(deleted_ids)}
