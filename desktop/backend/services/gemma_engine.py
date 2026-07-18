"""
Gemma 4 Engine — Local inference via Ollama.
Model: gemma3 (latest available Gemma via Ollama)
Falls back to pattern matching if Ollama is not running.
"""
import httpx
import json

OLLAMA_URL = "http://localhost:11434/api/generate"
MODEL = "gemma3"  # ollama pull gemma3


async def query_gemma(prompt: str, max_tokens: int = 200) -> str:
    """Send a prompt to local Gemma via Ollama. Returns raw text.

    connect=2s: when Ollama is down, a firewalled port can swallow the
    connect attempt until the full timeout — 20s of dead air before the
    fallback kicked in. Generation (read) still gets 60s once connected.
    """
    try:
        timeout = httpx.Timeout(connect=2.0, read=60.0, write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(OLLAMA_URL, json={
                "model": MODEL,
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": 0.25,
                    "num_predict": max_tokens,
                    "top_p": 0.9,
                },
            })
            resp.raise_for_status()
            return resp.json().get("response", "").strip()
    except Exception as e:
        raise RuntimeError(f"Ollama unavailable: {e}")


async def analyze_with_gemma(text: str, context: dict) -> dict:
    """
    Ask Gemma to analyze typed text and return a structured suggestion.
    context: { recent_files, calendar_events, app_name, time }
    """
    files_str = ", ".join(context.get("recent_files", [])) or "none"
    events_str = ", ".join(context.get("calendar_events", [])) or "none"

    prompt = f"""You are FlowState, a desktop productivity assistant plugin.
The user is typing in {context.get('app_name', 'an app')}.

Typed text: "{text}"
Recent files: {files_str}
Today's calendar: {events_str}
Current time: {context.get('time', 'unknown')}

Analyze the intent and return exactly ONE JSON suggestion. Types: file, calendar, rewrite, smartreply, none.
If typing mentions a file/document → type: file
If typing mentions a meeting/time/schedule → type: calendar  
If typing is a long message that could be improved → type: rewrite
If typing is a question/request needing a reply → type: smartreply
If no clear intent → type: none

Output ONLY valid JSON, nothing else:
{{"type": "file|calendar|rewrite|smartreply|none", "title": "short action title max 40 chars", "subtitle": "context explanation max 50 chars", "action_label": "1-2 word verb", "payload": "exact text to insert or filename"}}"""

    raw = await query_gemma(prompt, max_tokens=150)

    # Parse JSON from response
    try:
        # Find JSON block
        start = raw.find("{")
        end = raw.rfind("}") + 1
        if start >= 0 and end > start:
            return json.loads(raw[start:end])
    except Exception:
        pass

    return {"type": "none"}
