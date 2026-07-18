"""
Context Analyzer — enriches typed text with file/calendar context,
calls Gemma 4, and returns a structured suggestion card payload.
Falls back to fast pattern matching when Gemma is unavailable.
"""
import os
import glob
import time
import asyncio
from datetime import datetime
from services.gemma_engine import analyze_with_gemma

# Suggestions must feel instant. Gemma enrichment gets a hard cap; the fast
# pattern matcher answers immediately whenever it can.
GEMMA_ANALYZE_TIMEOUT_S = 6.0

# ── Simulated calendar events (replace with real calendar API) ──────────────
MOCK_CALENDAR = [
    "10:00 AM — Standup (30 min)",
    "2:00 PM — Design Review",
    "4:00 PM — 1:1 with Manager",
]

# Recent-files cache: globbing Documents/Downloads/Desktop on EVERY analyze
# call blocked the event loop for seconds on large folders.
_recent_cache: list[str] = []
_recent_cache_at: float = 0.0
RECENT_TTL_S = 60.0


def _scan_recent_files(limit: int = 8) -> list[str]:
    dirs = [
        os.path.expanduser("~/Documents"),
        os.path.expanduser("~/Downloads"),
        os.path.expanduser("~/Desktop"),
    ]
    files = []
    for d in dirs:
        if os.path.isdir(d):
            for ext in ("*.pdf", "*.docx", "*.xlsx", "*.pptx", "*.txt", "*.md"):
                files.extend(glob.glob(os.path.join(d, ext)))
    files.sort(key=lambda f: os.path.getmtime(f), reverse=True)
    return [os.path.basename(f) for f in files[:limit]]


async def get_recent_files(limit: int = 8) -> list[str]:
    """Recently modified files from common user dirs (cached, off-loop)."""
    global _recent_cache, _recent_cache_at
    now = time.monotonic()
    if not _recent_cache or now - _recent_cache_at > RECENT_TTL_S:
        _recent_cache = await asyncio.to_thread(_scan_recent_files, limit)
        _recent_cache_at = now
    return _recent_cache


def _fmt_size(n: int) -> str:
    if n >= 1024 * 1024:
        return f"{n / (1024*1024):.1f} MB"
    if n >= 1024:
        return f"{n / 1024:.0f} KB"
    return f"{n} B"


def _fast_pattern_match(text: str, files: list[dict]) -> dict | None:
    """
    Zero-latency pattern match — runs before Gemma for instant response.
    files: [{name, path, size}] — payload carries the FULL PATH so the
    Electron side can put the actual file on the clipboard.
    Returns suggestion dict or None.
    """
    t = text.lower()

    # File patterns: ONLY when typed words actually overlap a real file name.
    # (The old "no overlap → suggest most recent file" fallback produced
    # random, unrelated suggestions.)
    file_kws = ["report", "document", "file", "pdf", "sheet", "deck", "slides", "doc", "notes", "updated", "attach", "send"]
    if any(k in t for k in file_kws) and files:
        words = [w for w in t.replace(",", " ").replace(".", " ").split() if len(w) >= 2]
        best = None
        best_score = 0
        for f in files:
            name = str(f.get("name", "")).lower()
            score = sum(1 for w in words if w in name)
            if score > best_score:
                best, best_score = f, score
        if best is not None and best_score >= 1:
            return {
                "type": "file",
                "title": f"Attach: {best.get('name')}",
                "subtitle": f"Recently edited · {_fmt_size(int(best.get('size', 0)))}",
                "action_label": "Attach",
                "payload": best.get("path") or best.get("name"),
            }

    # Calendar / time patterns
    time_kws = ["meeting", "4pm", "4 pm", "busy at", "schedule", "available", "free at", "call at", "free?", "calendar"]
    if any(k in t for k in time_kws):
        return {
            "type": "calendar",
            "title": "Suggest: 6–7 PM available",
            "subtitle": "Based on your calendar today",
            "action_label": "Insert",
            "payload": "I'm free 6–7 PM if that works for you!",
        }

    # Rewrite: only on explicit authoring intent. Length alone fired on any
    # long sentence — random suggestion territory.
    if any(k in t for k in ["draft", "rewrite", "rephrase", "compose an email", "help me write"]):
        return {
            "type": "rewrite",
            "title": "Improve this text",
            "subtitle": "AI-powered rewrite available",
            "action_label": "Improve",
            "payload": text,
        }

    # Smart reply: a real question of some substance, not any "?"
    if t.endswith("?") and len(t) > 20 and any(k in t for k in ["can you", "could you", "would you", "will you", "are you"]):
        return {
            "type": "smartreply",
            "title": "Smart reply ready",
            "subtitle": "Gemma suggests a response",
            "action_label": "Reply",
            "payload": "Sure, I'll take care of that right away!",
        }

    return None


async def analyze_context(text: str, app_name: str = "Unknown",
                          provided_files: list[dict] | None = None) -> dict:
    """
    Main entry point. Returns suggestion dict with keys:
    type, title, subtitle, action_label, payload

    provided_files: permission-scoped files from Electron [{name, path, size}].
    When absent, falls back to scanning common user dirs (basenames only).
    """
    if not text or len(text.strip()) < 4:
        return {"type": "none"}

    if provided_files:
        files = provided_files
    else:
        files = [{"name": n, "path": None, "size": 0} for n in await get_recent_files()]
    now = datetime.now().strftime("%I:%M %p")

    # Step 1: Fast pattern match — if it hits, answer NOW. Waiting on local
    # LLM inference (10-20s on CPU) makes the overlay feel broken.
    fast = _fast_pattern_match(text, files)
    if fast:
        return fast

    # Step 2: No pattern hit — try Gemma, but capped so the overlay path
    # never blocks longer than GEMMA_ANALYZE_TIMEOUT_S.
    try:
        gemma_result = await asyncio.wait_for(
            analyze_with_gemma(text, {
                "app_name": app_name,
                "recent_files": [str(f.get("name", "")) for f in files],
                "calendar_events": MOCK_CALENDAR,
                "time": now,
            }),
            timeout=GEMMA_ANALYZE_TIMEOUT_S,
        )
        if gemma_result.get("type") != "none":
            return gemma_result
    except (RuntimeError, asyncio.TimeoutError):
        pass  # Ollama not running or too slow — no suggestion

    return {"type": "none"}
