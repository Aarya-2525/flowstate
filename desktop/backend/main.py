"""
FlowState Backend — FastAPI on localhost:8787

Endpoints:
  POST /api/analyze            — typed-text → suggestion card
  POST /api/ai/query           — local LLM (Ollama gemma3) + RAG over indexed docs
  GET  /api/context/current    — active context
  POST /api/context/update     — push context from monitor
  POST /api/index/start        — index user folders (background)
  GET  /api/index/status       — indexing progress + stats
  POST /api/search             — semantic search over documents
  /api/clipboard/*             — clipboard history + semantic search
  /api/settings, /api/storage  — preferences + interaction history
  GET  /health                 — liveness + component status
"""
import asyncio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from pydantic import BaseModel
from typing import Optional

from services.context_analyzer import analyze_context
from services.storage import init_database, save_interaction, cleanup_old_clips
from services.vector_store import remove_clips
from routers import settings, storage, ai, context, search, clipboard, graph

CLIP_CLEANUP_INTERVAL_S = 300   # sweep every 5 min
CLIP_MAX_AGE_MIN = 30


async def _clipboard_cleanup_loop():
    while True:
        await asyncio.sleep(CLIP_CLEANUP_INTERVAL_S)
        try:
            deleted = await cleanup_old_clips(CLIP_MAX_AGE_MIN)
            await remove_clips(deleted)
        except Exception:
            pass  # never let the sweeper kill the app


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_database()
    sweeper = asyncio.create_task(_clipboard_cleanup_loop())
    ollama_probe = asyncio.create_task(_ollama_probe_loop())
    yield
    sweeper.cancel()
    ollama_probe.cancel()


app = FastAPI(title="FlowState", version="0.3.0", lifespan=lifespan)

app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"], allow_headers=["*"])

app.include_router(settings.router,  prefix="/api/settings",  tags=["settings"])
app.include_router(storage.router,   prefix="/api/storage",   tags=["storage"])
app.include_router(ai.router,        prefix="/api/ai",        tags=["ai"])
app.include_router(context.router,   prefix="/api/context",   tags=["context"])
app.include_router(search.router,    prefix="/api",           tags=["search"])
app.include_router(clipboard.router, prefix="/api/clipboard", tags=["clipboard"])
app.include_router(graph.router,     prefix="/api/graph",     tags=["graph"])


# ── Core analyze endpoint ─────────────────────────────────────────────────────
class AnalyzeRequest(BaseModel):
    text: str
    app_name: Optional[str] = "Unknown"
    # Files from the Electron side (user-approved folders): [{name, path, size}]
    recent_files: Optional[list[dict]] = None


@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest):
    """
    Main FlowState endpoint.
    Takes text being typed + app context + permission-scoped file list.
    Returns a suggestion card payload or {"type": "none"}.
    """
    result = await analyze_context(req.text, req.app_name, req.recent_files)
    if result["type"] != "none":
        await save_interaction(req.text, req.app_name, result)
    return result


# Ollama status is cached: probing a closed port inline made every /health
# call take the full connect timeout (~1.5s on Windows), which stalled the
# Electron app's boot polling.
_ollama_ok = False


async def _ollama_probe_loop():
    global _ollama_ok
    import httpx
    while True:
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                r = await client.get("http://localhost:11434/api/tags")
                _ollama_ok = r.status_code == 200
        except Exception:
            _ollama_ok = False
        await asyncio.sleep(30)


@app.get("/health")
async def health():
    return {"status": "ok", "version": "0.3.0", "ollama": _ollama_ok}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8787, reload=True)
