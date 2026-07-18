"""
Knowledge Graph — entity extraction + relationship mapping over indexed content.

Runs hand-in-hand with the indexer: every chunk that gets embedded also gets
entity-extracted here. Heuristic regex extraction (fast, deterministic, no ML
deps) — good enough to link people ↔ projects ↔ deadlines across documents.

Entity types: person, email, date, project, topic
Edges: co-occurrence within a chunk (weighted by count)
Tasks: action-item sentences, with the nearest date attached as deadline
"""
import re
import uuid
from services.storage import get_db

# ── Extraction patterns ──────────────────────────────────────────────────────

RE_EMAIL = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")

# Capitalized bigrams (First Last). Filtered against non-name words below.
RE_PERSON_FULL = re.compile(r"\b([A-Z][a-z]{1,15}\s+[A-Z][a-z]{1,15})\b")
# Single first name right after a social cue word
RE_PERSON_CUE = re.compile(
    r"\b(?:with|from|by|cc|ask|tell|assigned to|meeting with|call)\s+([A-Z][a-z]{2,15})\b")
# Single first name followed by an action verb ("Jane to prepare", "Sarah suggested")
RE_PERSON_VERB = re.compile(
    r"\b([A-Z][a-z]{2,15})\s+(?:to\s+[a-z]+|suggested|said|asked|will|proposed|"
    r"mentioned|agreed|scheduled|prepared?|sent|shared|confirmed|owns?|leads?)\b")

RE_DATE = re.compile(
    r"\b("
    r"\d{4}-\d{2}-\d{2}"                                        # 2026-07-12
    r"|\d{1,2}/\d{1,2}(?:/\d{2,4})?"                            # 08/01, 8/1/26
    r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?"  # July 20
    r"|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*"     # 20 July
    r"|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day(?:\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?"  # Thursday 4pm
    r"|Q[1-4]\s+\d{4}"                                          # Q2 2026
    r")\b", re.IGNORECASE)

RE_PROJECT = re.compile(
    r"\b(?:project|initiative|feature|campaign)\s+([A-Z][\w-]{2,24})"
    r"|\b([A-Z][\w-]{2,24})\s+(?:project|initiative|launch|rollout)\b")

RE_TASK_CUE = re.compile(
    r"\b(action items?|todo|to-do|deadline|due|deliver|prepare|submit|finish|"
    r"complete|schedule|assigned|must|needs? to|has to|hire)\b", re.IGNORECASE)

# Words that match the person pattern but aren't names
NOT_NAMES = {
    "Action Items", "Meeting Notes", "Design Review", "Quarterly Report",
    "Next Meeting", "New York", "Los Angeles", "United States", "The End",
    "Cover Letter", "Best Regards", "Kind Regards", "Thank You", "Dear Sir",
}
NOT_FIRST = {
    "The", "This", "That", "Monday", "Tuesday", "Wednesday", "Thursday",
    "Friday", "Saturday", "Sunday", "January", "February", "March", "April",
    "May", "June", "July", "August", "September", "October", "November",
    "December", "Project", "Team", "Meeting", "Review", "Report", "Q1", "Q2",
}

MAX_SNIPPET = 200


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]


def extract_entities(text: str) -> list[tuple[str, str]]:
    """Return [(type, name)] found in text."""
    found: set[tuple[str, str]] = set()

    for m in RE_EMAIL.finditer(text):
        found.add(("email", m.group(0).lower()))

    for m in RE_PERSON_FULL.finditer(text):
        name = m.group(1)
        first = name.split()[0]
        if name not in NOT_NAMES and first not in NOT_FIRST:
            found.add(("person", name))

    for m in RE_PERSON_CUE.finditer(text):
        name = m.group(1)
        if name not in NOT_FIRST:
            found.add(("person", name))

    for m in RE_PERSON_VERB.finditer(text):
        name = m.group(1)
        if name not in NOT_FIRST:
            found.add(("person", name))

    for m in RE_DATE.finditer(text):
        found.add(("date", m.group(1)))

    for m in RE_PROJECT.finditer(text):
        name = m.group(1) or m.group(2)
        if name and name not in NOT_FIRST:
            found.add(("project", name))

    return list(found)


def extract_tasks(text: str) -> list[dict]:
    """Return [{text, deadline}] — action-item sentences with nearest date."""
    tasks = []
    for sent in _sentences(text):
        if len(sent) < 12 or len(sent) > 300:
            continue
        if RE_TASK_CUE.search(sent):
            date_m = RE_DATE.search(sent)
            tasks.append({
                "text": sent[:MAX_SNIPPET],
                "deadline": date_m.group(1) if date_m else None,
            })
    return tasks


# ── Ingest (called by the indexer) ───────────────────────────────────────────

async def _entity_id(db, etype: str, name: str) -> str:
    cur = await db.execute("SELECT id FROM kg_entities WHERE type=? AND name=?", (etype, name))
    row = await cur.fetchone()
    if row:
        return row[0]
    eid = str(uuid.uuid4())
    await db.execute("INSERT OR IGNORE INTO kg_entities(id,type,name) VALUES(?,?,?)", (eid, etype, name))
    return eid


async def ingest_file(path: str, chunks: list[str]):
    """Extract entities/tasks from a file's chunks and store graph rows.
    Clears previous graph data for this path first (re-index case)."""
    async with get_db() as db:
        await db.execute("DELETE FROM kg_mentions WHERE path=?", (path,))
        await db.execute("DELETE FROM kg_tasks WHERE source_path=?", (path,))

        for idx, chunk in enumerate(chunks):
            ents = extract_entities(chunk)
            eids = []
            for etype, name in ents:
                eid = await _entity_id(db, etype, name)
                eids.append(eid)
                snippet = chunk[:MAX_SNIPPET]
                await db.execute(
                    "INSERT INTO kg_mentions(id,entity_id,path,chunk_idx,snippet) VALUES(?,?,?,?,?)",
                    (str(uuid.uuid4()), eid, path, idx, snippet))

            # Co-occurrence edges within the chunk
            eids = sorted(set(eids))
            for i in range(len(eids)):
                for j in range(i + 1, len(eids)):
                    await db.execute(
                        "INSERT INTO kg_edges(a,b,weight) VALUES(?,?,1) "
                        "ON CONFLICT(a,b) DO UPDATE SET weight=weight+1",
                        (eids[i], eids[j]))

            for task in extract_tasks(chunk):
                await db.execute(
                    "INSERT INTO kg_tasks(id,text,deadline,source_path) VALUES(?,?,?,?)",
                    (str(uuid.uuid4()), task["text"], task["deadline"], path))

        await db.commit()


async def remove_file(path: str):
    async with get_db() as db:
        await db.execute("DELETE FROM kg_mentions WHERE path=?", (path,))
        await db.execute("DELETE FROM kg_tasks WHERE source_path=?", (path,))
        await db.commit()


# ── Queries ──────────────────────────────────────────────────────────────────

async def graph_stats() -> dict:
    async with get_db() as db:
        out = {}
        for label, sql in [
            ("entities", "SELECT COUNT(*) FROM kg_entities"),
            ("mentions", "SELECT COUNT(*) FROM kg_mentions"),
            ("edges", "SELECT COUNT(*) FROM kg_edges"),
            ("tasks", "SELECT COUNT(*) FROM kg_tasks WHERE done=0"),
        ]:
            cur = await db.execute(sql)
            out[label] = (await cur.fetchone())[0]
        return out


async def list_entities(etype: str | None = None, limit: int = 50) -> list[dict]:
    async with get_db() as db:
        if etype:
            cur = await db.execute(
                "SELECT e.id, e.type, e.name, COUNT(m.id) AS mentions "
                "FROM kg_entities e LEFT JOIN kg_mentions m ON m.entity_id=e.id "
                "WHERE e.type=? GROUP BY e.id ORDER BY mentions DESC LIMIT ?", (etype, limit))
        else:
            cur = await db.execute(
                "SELECT e.id, e.type, e.name, COUNT(m.id) AS mentions "
                "FROM kg_entities e LEFT JOIN kg_mentions m ON m.entity_id=e.id "
                "GROUP BY e.id ORDER BY mentions DESC LIMIT ?", (limit,))
        rows = await cur.fetchall()
        return [dict(zip(["id", "type", "name", "mentions"], r)) for r in rows]


async def entity_detail(name: str) -> dict | None:
    async with get_db() as db:
        cur = await db.execute(
            "SELECT id, type, name FROM kg_entities WHERE name=? COLLATE NOCASE", (name,))
        row = await cur.fetchone()
        if not row:
            return None
        eid, etype, ename = row

        cur = await db.execute(
            "SELECT path, chunk_idx, snippet FROM kg_mentions WHERE entity_id=? LIMIT 20", (eid,))
        mentions = [dict(zip(["path", "chunk_idx", "snippet"], r)) for r in await cur.fetchall()]

        cur = await db.execute("""
            SELECT e.name, e.type, x.weight FROM (
                SELECT b AS other, weight FROM kg_edges WHERE a=?
                UNION ALL
                SELECT a AS other, weight FROM kg_edges WHERE b=?
            ) x JOIN kg_entities e ON e.id=x.other
            ORDER BY x.weight DESC LIMIT 15""", (eid, eid))
        related = [dict(zip(["name", "type", "weight"], r)) for r in await cur.fetchall()]

        return {"id": eid, "type": etype, "name": ename,
                "mentions": mentions, "related": related}


async def list_tasks(limit: int = 50) -> list[dict]:
    async with get_db() as db:
        cur = await db.execute(
            "SELECT id, text, deadline, source_path, created_at FROM kg_tasks "
            "WHERE done=0 ORDER BY (deadline IS NULL), created_at DESC LIMIT ?", (limit,))
        rows = await cur.fetchall()
        return [dict(zip(["id", "text", "deadline", "source_path", "created_at"], r)) for r in rows]


async def related_files(query: str, limit: int = 6) -> list[dict]:
    """Files related to the query via the knowledge graph + semantic index.
    Returns [{path, filename, source: 'graph'|'semantic', via}].
    'graph' = an entity in the query is mentioned in that file (later:
    Obsidian wikilinks feed the same tables)."""
    import os as _os
    out: list[dict] = []
    seen: set[str] = set()

    # Graph channel: entities named in the query → files mentioning them
    QUERY_STOP = {
        "want", "some", "need", "send", "make", "have", "will", "this",
        "that", "with", "from", "give", "share", "attach", "upload", "the",
        "and", "for", "you", "can", "please", "about", "find", "show",
        "ppt", "pptx", "pdf", "doc", "docx", "xlsx", "excel", "word",
        "file", "files", "presentation", "sheet", "slides",
    }
    ents = extract_entities(query)
    for w in re.findall(r"\b[A-Za-z][A-Za-z0-9_-]{2,20}\b", query):
        if w.lower() not in QUERY_STOP:
            ents.append(("topic", w))
    checked: set[str] = set()
    async with get_db() as db:
        for _, name in ents:
            key = name.lower()
            if key in checked:
                continue
            checked.add(key)
            cur = await db.execute(
                "SELECT DISTINCT m.path, e.name FROM kg_mentions m "
                "JOIN kg_entities e ON e.id = m.entity_id "
                "WHERE e.name = ? COLLATE NOCASE LIMIT 4", (name,))
            for path, ename in await cur.fetchall():
                if path not in seen:
                    seen.add(path)
                    out.append({
                        "path": path,
                        "filename": _os.path.basename(path),
                        "source": "graph",
                        "via": ename,
                    })

    # Semantic channel: content similar to the query
    try:
        from services.vector_store import search_documents
        for r in await search_documents(query, limit=4):
            if r["score"] > 0.25 and r["path"] not in seen:
                seen.add(r["path"])
                out.append({
                    "path": r["path"],
                    "filename": r["filename"],
                    "source": "semantic",
                    "via": "similar content",
                })
    except Exception:
        pass

    return out[:limit]


async def facts_for_prompt(prompt: str, limit: int = 6) -> list[str]:
    """Graph facts about entities mentioned in the prompt — feeds RAG."""
    facts = []
    ents = extract_entities(prompt)
    # Also try plain capitalized words as entity-name candidates
    for w in re.findall(r"\b[A-Z][a-z]{2,15}\b", prompt):
        ents.append(("person", w))
    seen = set()
    for _, name in ents:
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        detail = await entity_detail(name)
        if not detail or not detail["mentions"]:
            continue
        rel = ", ".join(f"{r['name']} ({r['type']})" for r in detail["related"][:4])
        snip = detail["mentions"][0]["snippet"]
        fact = f"{detail['name']} [{detail['type']}]: mentioned in {len(detail['mentions'])} place(s)."
        if rel:
            fact += f" Connected to: {rel}."
        fact += f' Context: "{snip}"'
        facts.append(fact)
        if len(facts) >= limit:
            break
    return facts
