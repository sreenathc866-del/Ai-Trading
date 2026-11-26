from fastapi import APIRouter, Depends
from app.core.auth import get_current_user
from app.schemas.user import RiskSettings

router = APIRouter()

@router.get("/me")
async def get_my_profile(current_user: dict = Depends(get_current_user)):
    return {
        "uid": current_user.get("uid"),
        "email": current_user.get("email"),
        "name": current_user.get("name", "Trader"),
        "authenticated": True
    }

@router.get("/risk-settings", response_model=RiskSettings)
async def get_risk_settings(current_user: dict = Depends(get_current_user)):
    # Default risk settings conforming to non-negotiable rules
    return RiskSettings(
        user_id=current_user.get("uid", "default"),
        risk_per_trade_pct=0.5,
        max_daily_loss_pct=2.0,
        min_risk_reward_ratio=2.0,
        max_open_positions=3,
        emergency_stop=False
    )
