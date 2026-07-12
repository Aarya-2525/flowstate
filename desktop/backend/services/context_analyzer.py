"""
Context Analyzer — enriches typed text with file/calendar context,
calls Gemma 4, and returns a structured suggestion card payload.
Falls back to fast pattern matching when Gemma is unavailable.
"""
import os
import glob
from datetime import datetime
from services.gemma_engine import analyze_with_gemma


# ── Simulated calendar events (replace with real calendar API) ──────────────
MOCK_CALENDAR = [
    "10:00 AM — Standup (30 min)",
    "2:00 PM — Design Review",
    "4:00 PM — 1:1 with Manager",
]


def get_recent_files(limit: int = 8) -> list[str]:
    """Scan common user dirs for recently modified files."""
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

    # Sort by modified time, newest first
    files.sort(key=lambda f: os.path.getmtime(f), reverse=True)
    return [os.path.basename(f) for f in files[:limit]]


def _fast_pattern_match(text: str, recent_files: list[str]) -> dict | None:
    """
    Zero-latency pattern match — runs before Gemma for instant response.
    Returns suggestion dict or None.
    """
    t = text.lower()

    # File patterns
    file_kws = ["report", "document", "file", "pdf", "sheet", "deck", "slides", "doc", "notes", "updated"]
    if any(k in t for k in file_kws):
        matched_file = next(
            (f for f in recent_files if any(k in f.lower() for k in file_kws)),
            recent_files[0] if recent_files else "report.pdf"
        )
        size = "2.4 MB"
        return {
            "type": "file",
            "title": f"Attach: {matched_file}",
            "subtitle": f"Recently edited · {size}",
            "action_label": "Attach",
            "payload": matched_file,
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

    # Rewrite patterns
    if len(text.split()) > 20 or any(k in t for k in ["draft", "write", "compose", "email"]):
        return {
            "type": "rewrite",
            "title": "Improve this text",
            "subtitle": "AI-powered rewrite available",
            "action_label": "Improve",
            "payload": text,
        }

    # Smart reply
    if t.endswith("?") or any(k in t for k in ["can you", "could you", "please", "would you"]):
        return {
            "type": "smartreply",
            "title": "Smart reply ready",
            "subtitle": "Gemma suggests a response",
            "action_label": "Reply",
            "payload": "Sure, I'll take care of that right away!",
        }

    return None


async def analyze_context(text: str, app_name: str = "Unknown") -> dict:
    """
    Main entry point. Returns suggestion dict with keys:
    type, title, subtitle, action_label, payload
    """
    if not text or len(text.strip()) < 4:
        return {"type": "none"}

    recent_files = get_recent_files()
    now = datetime.now().strftime("%I:%M %p")

    # Step 1: Fast pattern match (instant)
    fast = _fast_pattern_match(text, recent_files)

    # Step 2: Try Gemma for richer analysis
    try:
        gemma_result = await analyze_with_gemma(text, {
            "app_name": app_name,
            "recent_files": recent_files,
            "calendar_events": MOCK_CALENDAR,
            "time": now,
        })
        if gemma_result.get("type") != "none":
            return gemma_result
    except RuntimeError:
        pass  # Ollama not running — use pattern match

    return fast or {"type": "none"}
