"""
Search Router — file indexing + semantic search endpoints.

POST /api/index/start   {folders: [...]}  → kick off background indexing
GET  /api/index/status                    → progress + stats
POST /api/search        {query, limit}    → semantic search over indexed docs
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from services.indexer import start_indexing, full_status, deindex_missing
from services.vector_store import search_documents, stats as vector_stats

router = APIRouter()


class IndexRequest(BaseModel):
    folders: list[str]


class SearchRequest(BaseModel):
    query: str
    limit: int = 8


@router.post("/index/start")
async def index_start(req: IndexRequest):
    if not req.folders:
        raise HTTPException(400, "No folders provided")
    await deindex_missing(req.folders)
    return start_indexing(req.folders)


@router.get("/index/status")
async def index_status():
    st = await full_status()
    st["vectors"] = await vector_stats()
    return st


@router.post("/search")
async def search(req: SearchRequest):
    if not req.query.strip():
        raise HTTPException(400, "Empty query")
    results = await search_documents(req.query, req.limit)
    return {"query": req.query, "results": results}
