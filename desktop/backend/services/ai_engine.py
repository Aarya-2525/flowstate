"""
AI Engine — local inference layer.

Order of preference:
  1. Local Gemma via Ollama (with RAG context from indexed documents)
  2. Structured stub fallback when Ollama isn't running
"""
from services.storage import save_conversation
from services.gemma_engine import query_gemma
from services.vector_store import search_documents
from services.knowledge_graph import facts_for_prompt


async def query_local_ai(prompt: str, context: dict = None) -> dict:
    """Answer a query using local LLM + retrieved document context."""
    if not prompt.strip():
        return {"response": "Please provide a query.", "model": "none"}

    # RAG: pull relevant chunks from indexed documents
    retrieved = []
    try:
        retrieved = await search_documents(prompt, limit=4)
    except Exception:
        pass  # vector store empty/unavailable — proceed without context

    context_block = ""
    if retrieved:
        snippets = "\n---\n".join(
            f"[{r['filename']}] {r['text'][:600]}" for r in retrieved if r["score"] > 0.2
        )
        if snippets:
            context_block = f"\nRelevant excerpts from the user's local files:\n{snippets}\n"

    # Knowledge graph: facts about people/projects/dates named in the prompt
    facts = []
    try:
        facts = await facts_for_prompt(prompt)
        if facts:
            context_block += "\nKnown facts from the user's knowledge graph:\n" + "\n".join(f"- {f}" for f in facts) + "\n"
    except Exception:
        pass

    app_context = ""
    if context:
        app_context = f"\nThe user is currently in: {context.get('app_name', 'Unknown')}. " \
                      f"Recent text: {str(context.get('text_snippet', ''))[:200]}"

    full_prompt = (
        "You are FlowState, a local privacy-first desktop assistant. "
        "Answer concisely and helpfully. If document excerpts are provided, use them "
        "and mention which file the answer came from.\n"
        f"{context_block}{app_context}\n\nUser question: {prompt}\n\nAnswer:"
    )

    try:
        response = await query_gemma(full_prompt, max_tokens=400)
        model = "gemma3 (local)"
        offline = False
    except RuntimeError:
        response = _generate_stub_response(prompt, retrieved, facts)
        model = "stub (Ollama offline)"
        offline = True

    context_id = context.get("id") if context else None
    await save_conversation(context_id, prompt, response, model=model)

    return {
        "response": response,
        "model": model,
        "offline": offline,
        "sources": [{"file": r["filename"], "score": r["score"]} for r in retrieved],
        "context_used": bool(retrieved or context),
    }


def _generate_stub_response(prompt: str, retrieved: list[dict], facts: list[str] | None = None) -> str:
    """Fallback when Ollama isn't running. Still useful: returns matching
    documents and knowledge-graph facts."""
    if facts:
        fact_lines = "\n".join(f"• {f}" for f in facts)
        doc_lines = ""
        if retrieved:
            doc_lines = "\n\nRelated files:\n" + "\n".join(
                f"• {r['filename']} (relevance {r['score']:.0%})" for r in retrieved[:3])
        return (
            f"From your knowledge graph:\n\n{fact_lines}{doc_lines}\n\n"
            f"(Ollama offline — start it for full AI answers.)"
        )
    if retrieved:
        lines = "\n".join(
            f"• {r['filename']} (relevance {r['score']:.0%}): {r['text'][:150]}…"
            for r in retrieved[:3]
        )
        return (
            f"Ollama is not running, so I can't generate an answer — but semantic search "
            f"found these relevant files:\n\n{lines}\n\n"
            f"Start Ollama (`ollama serve` + `ollama pull gemma3`) for full AI answers."
        )
    return (
        f"Received: \"{prompt}\"\n\n"
        "Ollama is not running and no indexed documents matched. "
        "Start Ollama (`ollama serve`, then `ollama pull gemma3`) to enable local AI, "
        "and index folders in Settings to enable semantic search."
    )
