from fastapi import APIRouter, Depends, Request, HTTPException
from pydantic import BaseModel, Field
from app.core.auth import get_current_user
from app.core.pin_security import verify_terminal_pin, verify_session_token
from app.schemas.user import RiskSettings

router = APIRouter()

class PinVerificationRequest(BaseModel):
    pin: str = Field(..., min_length=4, max_length=12, description="Terminal Access PIN")

@router.post("/verify-pin")
async def verify_pin_endpoint(req: PinVerificationRequest, request: Request):
    client_ip = request.client.host if request.client else "127.0.0.1"
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        client_ip = forwarded.split(",")[0].strip()

    is_valid, message, token = verify_terminal_pin(req.pin, client_ip)
    if not is_valid:
        raise HTTPException(status_code=401, detail=message)
    
    return {
        "success": True,
        "message": message,
        "token": token
    }

@router.get("/verify-token")
async def verify_token_endpoint(request: Request):
    auth_header = request.headers.get("authorization", "")
    token = ""
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
    elif auth_header.startswith("bearer "):
        token = auth_header[7:].strip()
    
    is_valid = verify_session_token(token)
    return {
        "valid": is_valid
    }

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
