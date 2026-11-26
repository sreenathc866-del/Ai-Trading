from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class PositionSizingRequest(BaseModel):
    symbol: str
    direction: str = Field(description="'BUY' or 'SELL'")
    entry_price: float
    stop_loss: float
    target: float
    account_capital: Optional[float] = 500000.0

class PositionSizingResponse(BaseModel):
    symbol: str
    direction: str
    entry_price: float
    stop_loss: float
    target: float
    risk_per_unit: float
    max_acceptable_risk: float
    quantity: int
    total_exposure: float
    risk_reward_ratio: float
    risk_percent: float
    is_valid: bool
    rejection_reason: Optional[str] = None

class CircuitBreakerStatus(BaseModel):
    daily_drawdown_amount: float
    daily_drawdown_pct: float
    max_daily_loss_pct: float = 2.0
    is_circuit_breaker_triggered: bool
    emergency_stop_active: bool
    open_positions_count: int
    max_open_positions: int = 3
    can_open_new_trade: bool
    reasons: List[str]

class TrailingStopRequest(BaseModel):
    direction: str
    entry_price: float
    current_price: float
    original_stop_loss: float
    current_stop_loss: float
    trailing_step_pct: Optional[float] = 0.5 # Trailing trigger step in %
    trail_by_atr: Optional[float] = None
