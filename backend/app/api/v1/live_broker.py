from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from pathlib import Path
from app.config import settings
from app.schemas.broker import LiveOrderRequest, LiveOrderResponse, BrokerConnectionStatus
from app.services.broker.angel_live import angel_live_broker
from app.services.broker.angel_one import angel_broker

router = APIRouter()

class BrokerCredentialsUpdate(BaseModel):
    api_key: str
    client_code: str
    password: str
    totp_secret: str

@router.post("/configure")
async def configure_broker(creds: BrokerCredentialsUpdate):
    """
    Saves and updates Angel One SmartAPI credentials in memory and .env file,
    then automatically attempts connection.
    """
    settings.ANGEL_API_KEY = creds.api_key.strip()
    settings.ANGEL_CLIENT_CODE = creds.client_code.strip()
    settings.ANGEL_PASSWORD = creds.password.strip()
    settings.ANGEL_TOTP_SECRET = creds.totp_secret.strip()

    angel_live_broker.api_key = settings.ANGEL_API_KEY
    angel_live_broker.client_code = settings.ANGEL_CLIENT_CODE
    angel_live_broker.password = settings.ANGEL_PASSWORD
    angel_live_broker.totp_secret = settings.ANGEL_TOTP_SECRET

    angel_broker.api_key = settings.ANGEL_API_KEY
    angel_broker.client_code = settings.ANGEL_CLIENT_CODE
    angel_broker.password = settings.ANGEL_PASSWORD
    angel_broker.totp_secret = settings.ANGEL_TOTP_SECRET

    # Persist to backend/.env
    env_path = Path(__file__).resolve().parent.parent.parent.parent / ".env"
    if env_path.exists():
        content = env_path.read_text(encoding="utf-8")
        import re
        content = re.sub(r'ANGEL_API_KEY=".*?"', f'ANGEL_API_KEY="{settings.ANGEL_API_KEY}"', content)
        content = re.sub(r'ANGEL_CLIENT_CODE=".*?"', f'ANGEL_CLIENT_CODE="{settings.ANGEL_CLIENT_CODE}"', content)
        content = re.sub(r'ANGEL_PASSWORD=".*?"', f'ANGEL_PASSWORD="{settings.ANGEL_PASSWORD}"', content)
        content = re.sub(r'ANGEL_TOTP_SECRET=".*?"', f'ANGEL_TOTP_SECRET="{settings.ANGEL_TOTP_SECRET}"', content)
        env_path.write_text(content, encoding="utf-8")

    success = angel_live_broker.connect()
    angel_broker.connect()
    return {
        "status": "AUTHENTICATED" if success else "CREDENTIALS_SAVED",
        "client_code": settings.ANGEL_CLIENT_CODE,
        "is_authenticated": success,
        "message": "Connected to Angel One SmartAPI." if success else "Credentials saved. Login verification pending or TOTP mismatch."
    }

@router.get("/funds")
async def get_broker_funds():
    """
    Returns live account balance, available margin, and collateral from Angel One RMS.
    """
    return angel_live_broker.get_funds()

@router.get("/status", response_model=BrokerConnectionStatus)
async def get_broker_status():
    """
    Returns Angel One SmartAPI connection, authentication status, and trading mode.
    """
    is_conn = angel_live_broker.is_connected()
    return BrokerConnectionStatus(
        broker_name="Angel One SmartAPI",
        is_authenticated=is_conn,
        client_code=angel_live_broker.client_code if is_conn else (angel_live_broker.client_code or "NOT_LINKED"),
        last_ping="CONNECTED" if is_conn else "DISCONNECTED",
        trading_mode="LIVE" if is_conn else "AWAITING_LOGIN",
        rate_limit_remaining=10
    )

@router.post("/connect")
async def connect_broker():
    """
    Attempts TOTP session login to Angel One SmartAPI.
    """
    success = angel_live_broker.connect()
    if not success:
        return {
            "status": "NOT_CONNECTED",
            "message": "Angel One API credentials unconfigured or invalid. Please configure your Client Code and API Key in settings."
        }
    return {
        "status": "AUTHENTICATED",
        "client_code": angel_live_broker.client_code,
        "message": "Angel One SmartAPI live trading session active."
    }

@router.post("/execute-order", response_model=LiveOrderResponse)
async def place_live_broker_order(req: LiveOrderRequest):
    """
    Routes an order to Angel One SmartAPI with pre-trade risk validation,
    SEBI order tagging, and duplicate order rejection.
    """
    try:
        order_res = angel_live_broker.place_order(req)
        return order_res
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.delete("/cancel/{order_id}")
async def cancel_broker_order(order_id: str):
    """
    Cancels an open order in Angel One.
    """
    cancelled = angel_live_broker.cancel_order(order_id)
    return {
        "order_id": order_id,
        "cancelled": cancelled,
        "message": "Order cancelled successfully." if cancelled else "Failed to cancel order."
    }
