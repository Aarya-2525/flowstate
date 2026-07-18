"""
Graph Router — knowledge graph queries.

GET /api/graph/stats               → entity/mention/edge/task counts
GET /api/graph/entities?type=&limit= → top entities by mention count
GET /api/graph/entity?name=        → mentions + related entities
GET /api/graph/tasks               → extracted action items (deadline-first)
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from services.knowledge_graph import graph_stats, list_entities, entity_detail, list_tasks, related_files

router = APIRouter()


class RelatedRequest(BaseModel):
    query: str
    limit: int = 6


@router.post("/related")
async def related(req: RelatedRequest):
    """Files related to the query via knowledge graph + semantic similarity."""
    if not req.query.strip():
        raise HTTPException(400, "Empty query")
    return {"files": await related_files(req.query, req.limit)}


@router.get("/stats")
async def stats():
    return await graph_stats()


@router.get("/entities")
async def entities(type: str | None = None, limit: int = 50):
    return {"entities": await list_entities(type, limit)}


@router.get("/entity")
async def entity(name: str):
    detail = await entity_detail(name)
    if not detail:
        raise HTTPException(404, f"Entity '{name}' not found")
    return detail


@router.get("/tasks")
async def tasks(limit: int = 50):
    return {"tasks": await list_tasks(limit)}
