from fastapi import APIRouter
from services.storage import get_interactions, clear_all_data

router = APIRouter()

@router.get("/history")
async def history(limit: int = 50):
    return {"interactions": await get_interactions(limit)}

@router.delete("/clear")
async def clear():
    await clear_all_data()
    return {"status": "cleared"}
