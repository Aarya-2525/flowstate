from fastapi import APIRouter
from services.storage import get_all_settings, update_setting
from pydantic import BaseModel

router = APIRouter()

@router.get("/")
async def get_settings():
    return await get_all_settings()

@router.patch("/")
async def patch_settings(data: dict):
    for k, v in data.items():
        await update_setting(k, str(v))
    return {"status": "updated"}

class ModeSet(BaseModel):
    mode: str

@router.put("/mode")
async def set_mode(body: ModeSet):
    await update_setting("mode", body.mode)
    return {"mode": body.mode}

@router.get("/mode")
async def get_mode():
    s = await get_all_settings()
    return {"mode": s.get("mode", "shortcut")}
