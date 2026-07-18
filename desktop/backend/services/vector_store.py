"""
Vector Store — ChromaDB persistent client for semantic search.

Two collections:
  - documents: chunks of indexed local files
  - clipboard: clipboard history entries

Embeddings: ChromaDB default (all-MiniLM-L6-v2 via ONNX, downloaded on first use,
runs fully locally afterwards). No torch dependency.
"""
import os
import asyncio

CHROMA_PATH = os.path.join(os.path.dirname(__file__), "..", "chroma_data")

_client = None
_docs = None
_clips = None
# Chroma calls are blocking (ONNX inference + sqlite writes); serialize them
# off the event loop with a lock so FastAPI stays responsive.
_lock = asyncio.Lock()


def _ensure_client():
    global _client, _docs, _clips
    if _client is None:
        # Lazy import: chromadb takes seconds to import. Importing at module
        # load made the whole server (and the app waiting on /health) slow.
        import chromadb
        _client = chromadb.PersistentClient(path=CHROMA_PATH)
        _docs = _client.get_or_create_collection("documents", metadata={"hnsw:space": "cosine"})
        _clips = _client.get_or_create_collection("clipboard", metadata={"hnsw:space": "cosine"})
    return _docs, _clips


async def _run(fn, *args):
    async with _lock:
        return await asyncio.to_thread(fn, *args)


# ── Documents ────────────────────────────────────────────────────────────────

def _add_chunks_sync(path: str, chunks: list[str]):
    docs, _ = _ensure_client()
    # Remove stale chunks for this file first (re-index case)
    docs.delete(where={"path": path})
    ids = [f"{path}::{i}" for i in range(len(chunks))]
    metas = [{"path": path, "chunk": i, "filename": os.path.basename(path)} for i in range(len(chunks))]
    docs.add(ids=ids, documents=chunks, metadatas=metas)


async def add_document_chunks(path: str, chunks: list[str]):
    if chunks:
        await _run(_add_chunks_sync, path, chunks)


def _add_batch_sync(entries: list[tuple[str, list[str]]]):
    """One embedding call for many files — much faster than per-file adds
    (the ONNX embedder batches internally)."""
    docs, _ = _ensure_client()
    ids, texts, metas = [], [], []
    for path, chunks in entries:
        docs.delete(where={"path": path})
        for i, c in enumerate(chunks):
            ids.append(f"{path}::{i}")
            texts.append(c)
            metas.append({"path": path, "chunk": i, "filename": os.path.basename(path)})
    if ids:
        docs.add(ids=ids, documents=texts, metadatas=metas)


async def add_documents_batch(entries: list[tuple[str, list[str]]]):
    if entries:
        await _run(_add_batch_sync, entries)


def _remove_document_sync(path: str):
    docs, _ = _ensure_client()
    docs.delete(where={"path": path})


async def remove_document(path: str):
    await _run(_remove_document_sync, path)


def _search_documents_sync(query: str, limit: int):
    docs, _ = _ensure_client()
    if docs.count() == 0:
        return []
    res = docs.query(query_texts=[query], n_results=min(limit, docs.count()))
    out = []
    for i in range(len(res["ids"][0])):
        meta = res["metadatas"][0][i]
        out.append({
            "path": meta["path"],
            "filename": meta["filename"],
            "chunk": meta["chunk"],
            "text": res["documents"][0][i],
            "score": round(1 - res["distances"][0][i], 4),  # cosine distance → similarity
        })
    return out


async def search_documents(query: str, limit: int = 8) -> list[dict]:
    return await _run(_search_documents_sync, query, limit)


# ── Clipboard ────────────────────────────────────────────────────────────────

def _add_clip_sync(clip_id: str, content: str):
    _, clips = _ensure_client()
    clips.add(ids=[clip_id], documents=[content], metadatas=[{"clip_id": clip_id}])


async def add_clip(clip_id: str, content: str):
    await _run(_add_clip_sync, clip_id, content)


def _remove_clips_sync(clip_ids: list[str]):
    _, clips = _ensure_client()
    clips.delete(ids=clip_ids)


async def remove_clips(clip_ids: list[str]):
    if clip_ids:
        await _run(_remove_clips_sync, clip_ids)


def _search_clips_sync(query: str, limit: int):
    _, clips = _ensure_client()
    if clips.count() == 0:
        return []
    res = clips.query(query_texts=[query], n_results=min(limit, clips.count()))
    return [
        {"clip_id": res["ids"][0][i],
         "text": res["documents"][0][i],
         "score": round(1 - res["distances"][0][i], 4)}
        for i in range(len(res["ids"][0]))
    ]


async def search_clips(query: str, limit: int = 8) -> list[dict]:
    return await _run(_search_clips_sync, query, limit)


def _stats_sync():
    docs, clips = _ensure_client()
    return {"document_chunks": docs.count(), "clipboard_entries": clips.count()}


async def stats() -> dict:
    return await _run(_stats_sync)
