from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime

class UserProfile(BaseModel):
    uid: str
    email: str
    display_name: Optional[str] = None
    role: str = "trader"
    created_at: datetime = Field(default_factory=datetime.utcnow)

class RiskSettings(BaseModel):
    user_id: str
    risk_per_trade_pct: float = Field(default=0.5, ge=0.1, le=5.0, description="Risk per trade as % of capital")
    max_daily_loss_pct: float = Field(default=2.0, ge=0.5, le=10.0, description="Max daily loss % before circuit breaker")
    min_risk_reward_ratio: float = Field(default=2.0, ge=1.0, description="Minimum acceptable Reward to Risk ratio")
    max_open_positions: int = Field(default=3, ge=1, le=10)
    emergency_stop: bool = Field(default=False, description="Emergency stop status")
