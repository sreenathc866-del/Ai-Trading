from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class LiveOrderRequest(BaseModel):
    symbol: str
    token: str
    exchange: str = "NSE"
    transaction_type: str = Field(description="'BUY' or 'SELL'")
    order_type: str = Field(default="LIMIT", description="'LIMIT', 'MARKET', 'STOPLOSS_LIMIT'")
    product_type: str = Field(default="INTRADAY", description="'INTRADAY' (MIS) or 'DELIVERY' (CNC)")
    price: float
    trigger_price: Optional[float] = 0.0
    quantity: int
    stop_loss: float
    target: float
    strategy_tag: Optional[str] = "AI_AUTO_V1"

class LiveOrderResponse(BaseModel):
    order_id: str
    broker: str = "ANGEL_ONE"
    status: str = Field(description="'SUBMITTED', 'OPEN', 'COMPLETE', 'REJECTED', 'CANCELLED'")
    symbol: str
    quantity: int
    filled_quantity: int
    average_price: float
    message: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class BrokerConnectionStatus(BaseModel):
    broker_name: str = "Angel One SmartAPI"
    is_authenticated: bool
    client_code: Optional[str] = None
    last_ping: str
    trading_mode: str = Field(default="PAPER", description="'PAPER' or 'LIVE'")
    session_expiry: Optional[str] = None
    rate_limit_remaining: int = 10
