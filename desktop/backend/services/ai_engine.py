"""
AI Engine — Local inference layer.
Currently a stub that returns intelligent fallback responses.
Will integrate Google AI Edge + Gemma models in Phase 5.
"""

from services.storage import save_conversation


# Model state
_model_loaded = False
_model = None


async def query_local_ai(prompt: str, context: dict = None) -> dict:
    """
    Process an AI query locally.
    Phase 1: Returns structured fallback responses.
    Phase 5: Will use Gemma for real inference.
    """
    if not prompt.strip():
        return {"response": "Please provide a query.", "model": "none"}

    # Build context-aware prompt
    context_str = ""
    if context:
        context_str = f" (Context: {context.get('app_name', 'Unknown')} — {context.get('text_snippet', '')[:200]})"

    # Stub response — will be replaced with Gemma inference
    response = _generate_stub_response(prompt, context_str)

    # Save to conversation history
    context_id = context.get("id") if context else None
    await save_conversation(context_id, prompt, response, model="stub-v0.1")

    return {
        "response": response,
        "model": "stub-v0.1",
        "offline": True,
        "context_used": bool(context),
    }


def _generate_stub_response(prompt: str, context: str = "") -> str:
    """Generate a structured fallback response."""
    prompt_lower = prompt.lower()

    if any(kw in prompt_lower for kw in ["help", "what can you do", "commands"]):
        return (
            "🔥 FlowState Commands:\n"
            "• Ask AI — Natural language queries (processed locally)\n"
            "• View Context — See what I understand about your current work\n"
            "• Clipboard History — Access recent clipboard items\n"
            "• Quick Note — Capture a thought instantly\n"
            "• Calculator — Quick math\n"
            "• Settings — Configure FlowState behavior\n\n"
            "Tip: Type anything and press Enter to ask me!"
        )
    elif any(kw in prompt_lower for kw in ["summarize", "summary", "tldr"]):
        return f"📋 I'll summarize your content once the Gemma model is loaded.{context}\n\n[AI Engine: Awaiting model integration — Phase 5]"
    elif any(kw in prompt_lower for kw in ["write", "draft", "compose"]):
        return f"✍️ I'll help you write that once inference is active.{context}\n\n[AI Engine: Awaiting model integration — Phase 5]"
    else:
        return (
            f"💡 Received: \"{prompt}\"\n\n"
            f"FlowState AI is running in stub mode (Phase 1).\n"
            f"Local Gemma inference will be available in Phase 5.\n"
            f"All queries are stored locally and never sent to the cloud."
        )
