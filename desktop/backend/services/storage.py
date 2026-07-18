"""
Storage Service — Async SQLite for FlowState interactions.
"""
import aiosqlite, os, uuid
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'flowstate.db')


def get_db():
    # Return the (awaitable, async-context-manager) connection object without
    # awaiting it — callers use `async with get_db() as db`. Awaiting here AND
    # in `async with` starts aiosqlite's worker thread twice (RuntimeError).
    return aiosqlite.connect(DB_PATH)


async def init_database():
    async with get_db() as db:
        await db.executescript("""
            CREATE TABLE IF NOT EXISTS interactions (
                id TEXT PRIMARY KEY,
                text TEXT, app_name TEXT,
                suggestion_type TEXT, suggestion_title TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS preferences (
                key TEXT PRIMARY KEY, value TEXT,
                updated_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS contexts (
                id TEXT PRIMARY KEY,
                app_name TEXT, window_title TEXT, text_snippet TEXT,
                session_id TEXT,
                created_at TEXT, expires_at TEXT
            );
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                context_id TEXT, prompt TEXT, response TEXT, model TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS indexed_files (
                path TEXT PRIMARY KEY,
                mtime REAL, size INTEGER, chunks INTEGER,
                indexed_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS clipboard_history (
                id TEXT PRIMARY KEY,
                content TEXT, source_app TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS kg_entities (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,          -- person | email | date | project | topic
                name TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now')),
                UNIQUE(type, name)
            );
            CREATE TABLE IF NOT EXISTS kg_mentions (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                path TEXT NOT NULL,
                chunk_idx INTEGER,
                snippet TEXT,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS kg_edges (
                a TEXT NOT NULL,             -- entity_id
                b TEXT NOT NULL,             -- entity_id
                weight INTEGER DEFAULT 1,
                PRIMARY KEY (a, b)
            );
            CREATE TABLE IF NOT EXISTS kg_tasks (
                id TEXT PRIMARY KEY,
                text TEXT NOT NULL,
                deadline TEXT,
                source_path TEXT,
                done INTEGER DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_interactions_created ON interactions(created_at);
            CREATE INDEX IF NOT EXISTS idx_clipboard_created ON clipboard_history(created_at);
            CREATE INDEX IF NOT EXISTS idx_mentions_entity ON kg_mentions(entity_id);
            CREATE INDEX IF NOT EXISTS idx_mentions_path ON kg_mentions(path);
        """)
        for key, val in [("mode","shortcut"), ("shortcut","Alt+Space"), ("theme","dark")]:
            await db.execute("INSERT OR IGNORE INTO preferences(key,value) VALUES(?,?)", (key,val))
        await db.commit()


async def save_interaction(text: str, app_name: str, suggestion: dict):
    async with get_db() as db:
        await db.execute(
            "INSERT INTO interactions(id,text,app_name,suggestion_type,suggestion_title) VALUES(?,?,?,?,?)",
            (str(uuid.uuid4()), text[:500], app_name,
             suggestion.get("type"), suggestion.get("title")))
        await db.commit()


async def get_all_settings() -> dict:
    async with get_db() as db:
        cur = await db.execute("SELECT key,value FROM preferences")
        return {r[0]: r[1] for r in await cur.fetchall()}


async def update_setting(key: str, value: str):
    async with get_db() as db:
        await db.execute(
            "INSERT INTO preferences(key,value,updated_at) VALUES(?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",
            (key, value, datetime.utcnow().isoformat()))
        await db.commit()


async def get_interactions(limit: int = 50):
    async with get_db() as db:
        cur = await db.execute(
            "SELECT id,text,app_name,suggestion_type,suggestion_title,created_at "
            "FROM interactions ORDER BY created_at DESC LIMIT ?", (limit,))
        rows = await cur.fetchall()
        return [dict(zip(["id","text","app_name","type","title","created_at"], r)) for r in rows]


async def save_conversation(context_id: str | None, prompt: str, response: str, model: str = "unknown"):
    async with get_db() as db:
        await db.execute(
            "INSERT INTO conversations(id,context_id,prompt,response,model) VALUES(?,?,?,?,?)",
            (str(uuid.uuid4()), context_id, prompt[:2000], response[:8000], model))
        await db.commit()


# ── Indexed files bookkeeping ────────────────────────────────────────────────

async def get_indexed_map() -> dict[str, tuple[float, int]]:
    """All indexed files in ONE query — per-file lookups opened a fresh
    SQLite connection each (≈100ms × N files on Windows)."""
    async with get_db() as db:
        cur = await db.execute("SELECT path, mtime, size FROM indexed_files")
        return {r[0]: (r[1], r[2]) for r in await cur.fetchall()}


async def get_indexed_file(path: str) -> dict | None:
    async with get_db() as db:
        cur = await db.execute("SELECT path,mtime,size,chunks FROM indexed_files WHERE path=?", (path,))
        row = await cur.fetchone()
        return dict(zip(["path", "mtime", "size", "chunks"], row)) if row else None


async def upsert_indexed_file(path: str, mtime: float, size: int, chunks: int):
    async with get_db() as db:
        await db.execute(
            "INSERT INTO indexed_files(path,mtime,size,chunks,indexed_at) VALUES(?,?,?,?,datetime('now')) "
            "ON CONFLICT(path) DO UPDATE SET mtime=excluded.mtime,size=excluded.size,"
            "chunks=excluded.chunks,indexed_at=excluded.indexed_at",
            (path, mtime, size, chunks))
        await db.commit()


async def remove_indexed_file(path: str):
    async with get_db() as db:
        await db.execute("DELETE FROM indexed_files WHERE path=?", (path,))
        await db.commit()


async def get_index_stats() -> dict:
    async with get_db() as db:
        cur = await db.execute("SELECT COUNT(*), COALESCE(SUM(chunks),0), MAX(indexed_at) FROM indexed_files")
        row = await cur.fetchone()
        return {"files": row[0], "chunks": row[1], "last_indexed_at": row[2]}


# ── Clipboard history ────────────────────────────────────────────────────────

async def save_clip(content: str, source_app: str = "") -> str:
    clip_id = str(uuid.uuid4())
    async with get_db() as db:
        # Skip if identical to most recent clip (clipboard polling produces dupes)
        cur = await db.execute("SELECT content FROM clipboard_history ORDER BY created_at DESC LIMIT 1")
        last = await cur.fetchone()
        if last and last[0] == content:
            return ""
        await db.execute(
            "INSERT INTO clipboard_history(id,content,source_app) VALUES(?,?,?)",
            (clip_id, content[:10000], source_app))
        await db.commit()
    return clip_id


async def get_clips(limit: int = 50) -> list[dict]:
    async with get_db() as db:
        cur = await db.execute(
            "SELECT id,content,source_app,created_at FROM clipboard_history "
            "ORDER BY created_at DESC LIMIT ?", (limit,))
        rows = await cur.fetchall()
        return [dict(zip(["id", "content", "source_app", "created_at"], r)) for r in rows]


async def cleanup_old_clips(max_age_minutes: int = 30) -> list[str]:
    """Delete clips older than max_age_minutes. Returns deleted ids (for vector-store cleanup)."""
    async with get_db() as db:
        cur = await db.execute(
            "SELECT id FROM clipboard_history WHERE created_at < datetime('now', ?)",
            (f"-{max_age_minutes} minutes",))
        ids = [r[0] for r in await cur.fetchall()]
        if ids:
            await db.execute(
                "DELETE FROM clipboard_history WHERE created_at < datetime('now', ?)",
                (f"-{max_age_minutes} minutes",))
            await db.commit()
    return ids


async def clear_all_data():
    async with get_db() as db:
        await db.execute("DELETE FROM interactions")
        await db.execute("DELETE FROM conversations")
        await db.execute("DELETE FROM contexts")
        await db.execute("DELETE FROM clipboard_history")
        await db.commit()
