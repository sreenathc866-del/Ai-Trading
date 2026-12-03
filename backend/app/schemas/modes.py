from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class TradingModeUpdateRequest(BaseModel):
    mode: str = Field(description="'MANUAL', 'APPROVAL', or 'AUTOMATIC'")
    disclaimer_acknowledged: bool = Field(default=False, description="User must acknowledge risk disclaimer for automatic mode")
    daily_max_loss_limit: Optional[float] = Field(default=10000.0, description="Hard cap on daily loss before auto shutdown")
    max_capital_allocation: Optional[float] = Field(default=100000.0, description="Max capital allowed for automatic deployment")

class TradingModeStatus(BaseModel):
    active_mode: str = Field(default="MANUAL", description="'MANUAL', 'APPROVAL', or 'AUTOMATIC'")
    is_automatic_enabled: bool = False
    disclaimer_acknowledged: bool = False
    daily_max_loss_limit: float = 10000.0
    max_capital_allocation: float = 100000.0
    safety_checks_passed: bool = True
    emergency_stop_ready: bool = True
    compliance_notes: List[str]
    last_updated: datetime = Field(default_factory=datetime.utcnow)

class TradeApprovalRequest(BaseModel):
    signal_id: str
    symbol: str
    direction: str
    quantity: int
    entry_price: float
    stop_loss: float
    target: float
    approved: bool

class AutoTradeTriggerRequest(BaseModel):
    max_acceptable_loss: Optional[float] = Field(default=None, description="Max acceptable loss for the day in ₹ or %")
    max_loss_type: Optional[str] = Field(default="AMOUNT", description="'AMOUNT' (₹) or 'PERCENT' (%)")
    profit_target: Optional[float] = Field(default=None, description="Daily target profit for the session in ₹")
    max_capital: Optional[float] = Field(default=None, description="Max Demat capital (₹) allocated to Stocks auto-trade")
