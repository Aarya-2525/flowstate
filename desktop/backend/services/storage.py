"""
Storage Service — Async SQLite for FlowState interactions.
"""
import aiosqlite, os, uuid
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'flowstate.db')


async def get_db():
    return await aiosqlite.connect(DB_PATH)


async def init_database():
    async with await get_db() as db:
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
            CREATE INDEX IF NOT EXISTS idx_interactions_created ON interactions(created_at);
        """)
        for key, val in [("mode","shortcut"), ("shortcut","Alt+Space"), ("theme","dark")]:
            await db.execute("INSERT OR IGNORE INTO preferences(key,value) VALUES(?,?)", (key,val))
        await db.commit()


async def save_interaction(text: str, app_name: str, suggestion: dict):
    async with await get_db() as db:
        await db.execute(
            "INSERT INTO interactions(id,text,app_name,suggestion_type,suggestion_title) VALUES(?,?,?,?,?)",
            (str(uuid.uuid4()), text[:500], app_name,
             suggestion.get("type"), suggestion.get("title")))
        await db.commit()


async def get_all_settings() -> dict:
    async with await get_db() as db:
        cur = await db.execute("SELECT key,value FROM preferences")
        return {r[0]: r[1] for r in await cur.fetchall()}


async def update_setting(key: str, value: str):
    async with await get_db() as db:
        await db.execute(
            "INSERT INTO preferences(key,value,updated_at) VALUES(?,?,?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",
            (key, value, datetime.utcnow().isoformat()))
        await db.commit()


async def get_interactions(limit: int = 50):
    async with await get_db() as db:
        cur = await db.execute(
            "SELECT id,text,app_name,suggestion_type,suggestion_title,created_at "
            "FROM interactions ORDER BY created_at DESC LIMIT ?", (limit,))
        rows = await cur.fetchall()
        return [dict(zip(["id","text","app_name","type","title","created_at"], r)) for r in rows]


async def clear_all_data():
    async with await get_db() as db:
        await db.execute("DELETE FROM interactions")
        await db.commit()
