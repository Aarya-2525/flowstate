"""
FlowState Backend — FastAPI on localhost:8787
Primary endpoint: POST /api/analyze
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from pydantic import BaseModel
from typing import Optional

from services.context_analyzer import analyze_context
from services.storage import init_database, save_interaction
from routers import settings, storage


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_database()
    yield


app = FastAPI(title="FlowState", version="0.2.0", lifespan=lifespan)

app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"], allow_headers=["*"])

app.include_router(settings.router, prefix="/api/settings", tags=["settings"])
app.include_router(storage.router,  prefix="/api/storage",  tags=["storage"])


# ── Core analyze endpoint ─────────────────────────────────────────────────────
class AnalyzeRequest(BaseModel):
    text: str
    app_name: Optional[str] = "Unknown"


@app.post("/api/analyze")
async def analyze(req: AnalyzeRequest):
    """
    Main FlowState endpoint.
    Takes text being typed + app context.
    Returns a suggestion card payload or {"type": "none"}.
    """
    result = await analyze_context(req.text, req.app_name)
    if result["type"] != "none":
        await save_interaction(req.text, req.app_name, result)
    return result


@app.get("/health")
async def health():
    return {"status": "ok", "model": "gemma3", "version": "0.2.0"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8787, reload=True)
