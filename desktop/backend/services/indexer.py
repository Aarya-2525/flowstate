"""
Indexer — walks user-approved folders, parses documents, chunks text,
and stores embeddings in the vector store.

Fast path: the Rust sidecar (native/fs-indexer) walks folders and chunks
.txt/.md natively, streaming JSON lines. Python parses .pdf/.docx and does
all embedding (batched — one embed call per BATCH_CHUNKS chunks).

Fallback: pure-Python walk + parse when the Rust binary isn't built.

Incremental: re-indexes only when mtime/size changed.
"""
import os
import json
import asyncio
from services.vector_store import add_documents_batch, remove_document
from services.knowledge_graph import ingest_file as kg_ingest, remove_file as kg_remove
from services.storage import (
    get_indexed_file, get_indexed_map, upsert_indexed_file, remove_indexed_file,
    get_index_stats,
)

MAX_FILE_MB = 20
MAX_DEPTH = 6
CHUNK_SIZE = 900      # chars per chunk
CHUNK_OVERLAP = 150
BATCH_CHUNKS = 64     # flush to vector store when this many chunks accumulate
MAX_CHUNKS_PER_FILE = 120   # ~100K chars; textbooks otherwise take minutes each
MAX_PDF_PAGES = 150         # parse cap — embedding whole textbooks isn't worth it
PARSE_WORKERS = 4           # concurrent pdf/docx parsers
SKIP_DIRS = {"node_modules", "venv", ".venv", "__pycache__", ".git", "dist", "build", "chroma_data", "target"}

RUST_BIN = os.path.join(
    os.path.dirname(__file__), "..", "native", "fs-indexer", "target", "release",
    "fs-indexer.exe" if os.name == "nt" else "fs-indexer",
)

# ── Indexing status (polled by the UI) ───────────────────────────────────────
_status = {
    "state": "idle",       # idle | scanning | indexing | done | error
    "current_file": None,
    "files_done": 0,
    "files_total": 0,
    "errors": [],
    "scanner": "python",   # python | rust
}


def get_status() -> dict:
    return dict(_status)


# ── Parsers (Python side: pdf/docx + fallback txt/md) ────────────────────────

def _parse_txt(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        return f.read()


def _parse_pdf(path: str) -> str:
    from pypdf import PdfReader
    reader = PdfReader(path)
    pages = reader.pages[:MAX_PDF_PAGES]
    return "\n".join(page.extract_text() or "" for page in pages)


def _parse_docx(path: str) -> str:
    import docx
    d = docx.Document(path)
    return "\n".join(p.text for p in d.paragraphs)


PARSERS = {
    ".txt": _parse_txt,
    ".md": _parse_txt,
    ".pdf": _parse_pdf,
    ".docx": _parse_docx,
}

# Everything indexable. html/xlsx/pptx are parsed by the Rust sidecar only —
# in pure-Python fallback mode they're scanned but skipped at parse time.
INDEXABLE_EXTS = {".txt", ".md", ".pdf", ".docx", ".pptx", ".xlsx", ".html", ".htm"}


def _chunk(text: str) -> list[str]:
    """Split text into overlapping chunks, breaking at paragraph/sentence edges when possible."""
    text = text.strip()
    if not text:
        return []
    chunks = []
    start = 0
    while start < len(text):
        end = start + CHUNK_SIZE
        if end < len(text):
            for sep in ("\n\n", ". ", " "):
                cut = text.rfind(sep, start + CHUNK_SIZE // 2, end)
                if cut != -1:
                    end = cut + len(sep)
                    break
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        start = end - CHUNK_OVERLAP
    return chunks


# ── Scanners ─────────────────────────────────────────────────────────────────

def _rust_run(args: list[str], timeout: int = 300) -> list[dict] | None:
    import subprocess
    try:
        # subprocess.run (not asyncio subprocess): asyncio's version raises
        # NotImplementedError on Windows selector event loops.
        res = subprocess.run([RUST_BIN, *args], capture_output=True, timeout=timeout)
        if res.returncode != 0:
            return None
        entries = []
        for line in res.stdout.decode("utf-8", errors="ignore").splitlines():
            line = line.strip()
            if line:
                try:
                    entries.append(json.loads(line))
                except json.JSONDecodeError:
                    pass
        return entries
    except Exception:
        return None


async def _scan_rust(folders: list[str]) -> list[dict] | None:
    """Fast metadata-only walk. Returns [{path, mtime, size, chunks: None}]
    or None if the binary is missing/failed."""
    if not os.path.isfile(RUST_BIN):
        return None
    return await asyncio.to_thread(_rust_run, ["--meta-only", *folders], 60)


PARSE_BATCH_FILES = 40  # keep command line under Windows arg-length limits


async def _rust_parse(paths: list[str]) -> dict[str, list[str] | None]:
    """Parse ONLY the given files with the Rust sidecar (txt/md/pdf).
    Returns {path: chunks | None}. None = Rust couldn't parse (docx, scanned
    pdf) — Python handles those."""
    out: dict[str, list[str] | None] = {p: None for p in paths}
    if not os.path.isfile(RUST_BIN):
        return out
    for i in range(0, len(paths), PARSE_BATCH_FILES):
        batch = paths[i:i + PARSE_BATCH_FILES]
        entries = await asyncio.to_thread(_rust_run, ["--parse", *batch], 300)
        for e in entries or []:
            out[e["path"]] = e.get("chunks")
    return out


def _scan_python(folders: list[str]) -> list[dict]:
    """Fallback scanner: walk + stat only (parse happens later)."""
    out = []
    for root_folder in folders:
        if not os.path.isdir(root_folder):
            continue
        base_depth = root_folder.rstrip(os.sep).count(os.sep)
        for dirpath, dirnames, filenames in os.walk(root_folder):
            if dirpath.count(os.sep) - base_depth >= MAX_DEPTH:
                dirnames.clear()
                continue
            dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".")]
            for name in filenames:
                ext = os.path.splitext(name)[1].lower()
                if ext in INDEXABLE_EXTS:
                    p = os.path.join(dirpath, name)
                    try:
                        st = os.stat(p)
                        if st.st_size <= MAX_FILE_MB * 1024 * 1024:
                            out.append({"path": p, "mtime": st.st_mtime, "size": st.st_size, "chunks": None})
                    except OSError:
                        pass
    return out


# ── Core indexing ────────────────────────────────────────────────────────────

_parse_sem = asyncio.Semaphore(PARSE_WORKERS)


async def _chunks_for_entry(entry: dict) -> list[str] | None:
    """Resolve chunks for an entry: use Rust-provided chunks, else parse here."""
    if entry.get("chunks") is not None:
        return entry["chunks"][:MAX_CHUNKS_PER_FILE]
    path = entry["path"]
    parser = PARSERS.get(os.path.splitext(path)[1].lower())
    if not parser:
        return None
    try:
        async with _parse_sem:
            text = await asyncio.to_thread(parser, path)
    except Exception as e:
        _status["errors"].append(f"{os.path.basename(path)}: {e}")
        return None
    return _chunk(text)[:MAX_CHUNKS_PER_FILE]


_index_task: asyncio.Task | None = None


async def _run_index(folders: list[str]):
    _status.update(state="scanning", files_done=0, files_total=0, errors=[], current_file=None)

    entries = await _scan_rust(folders)
    if entries is not None:
        _status["scanner"] = "rust"
    else:
        _status["scanner"] = "python"
        entries = await asyncio.to_thread(_scan_python, folders)

    _status.update(state="indexing", files_total=len(entries))

    batch: list[tuple[str, list[str]]] = []       # (path, chunks) pending embed
    batch_meta: list[tuple[str, float, int, int]] = []  # bookkeeping rows
    batch_size = 0

    async def flush():
        nonlocal batch, batch_meta, batch_size
        if not batch:
            return
        await add_documents_batch(batch)
        # Knowledge graph rides along: same chunks, entity extraction pass
        for path, chunks in batch:
            try:
                await kg_ingest(path, chunks)
            except Exception as e:
                _status["errors"].append(f"kg: {os.path.basename(path)}: {e}")
        for path, mtime, size, n in batch_meta:
            await upsert_indexed_file(path, mtime, size, n)
        batch, batch_meta, batch_size = [], [], 0

    # Split unchanged (skip instantly) from changed (parse + embed).
    # Bulk map: one DB query instead of one connection per file.
    indexed = await get_indexed_map()
    changed = []
    for entry in entries:
        prev = indexed.get(entry["path"])
        if prev and prev[0] == entry["mtime"] and prev[1] == entry["size"]:
            _status["files_done"] += 1
        else:
            changed.append(entry)

    # Rust parses ONLY the changed files (meta scan carries no chunks).
    # Files Rust can't handle (docx, scanned PDFs) stay chunks=None and go
    # through the Python parsers below.
    if _status["scanner"] == "rust" and changed:
        parsed = await _rust_parse([e["path"] for e in changed])
        for e in changed:
            if parsed.get(e["path"]) is not None:
                e["chunks"] = parsed[e["path"]]

    # Parse concurrently (bounded by PARSE_WORKERS); embed batches as
    # parses complete — parsing overlaps embedding instead of alternating.
    async def parse_one(entry):
        return entry, await _chunks_for_entry(entry)

    for fut in asyncio.as_completed([parse_one(e) for e in changed]):
        entry, chunks = await fut
        path = entry["path"]
        _status["current_file"] = os.path.basename(path)
        if chunks:
            batch.append((path, chunks))
            batch_meta.append((path, entry["mtime"], entry["size"], len(chunks)))
            batch_size += len(chunks)
            if batch_size >= BATCH_CHUNKS:
                await flush()
        else:
            # Unparseable (scanned PDF, unsupported content): record it with
            # chunks=0 anyway — otherwise it gets re-parsed on EVERY run.
            await upsert_indexed_file(path, entry["mtime"], entry["size"], 0)
        _status["files_done"] += 1

    await flush()
    _status.update(state="done", current_file=None)


def start_indexing(folders: list[str]) -> dict:
    """Kick off background indexing. Returns immediately with status."""
    global _index_task
    if _index_task and not _index_task.done():
        return {"started": False, "reason": "already indexing", **get_status()}
    _index_task = asyncio.get_event_loop().create_task(_run_index(folders))
    return {"started": True, **get_status()}


async def full_status() -> dict:
    stats = await get_index_stats()
    return {**get_status(), **stats}


async def deindex_missing(folders: list[str]):
    """Remove entries for files that no longer exist on disk."""
    from services.storage import get_db
    async with get_db() as db:
        cur = await db.execute("SELECT path FROM indexed_files")
        paths = [r[0] for r in await cur.fetchall()]
    for p in paths:
        if not os.path.exists(p):
            await remove_document(p)
            await remove_indexed_file(p)
            await kg_remove(p)
