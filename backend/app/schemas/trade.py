from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class PaperOrderRequest(BaseModel):
    symbol: str
    direction: str = Field(description="'BUY' or 'SELL'")
    order_type: str = Field(default="MARKET", description="'MARKET' or 'LIMIT'")
    entry_price: float
    stop_loss: float
    target: float
    quantity: int
    strategy_name: Optional[str] = "AI_BREAKOUT_CONFLUENCE"

class PaperPosition(BaseModel):
    id: str
    symbol: str
    direction: str
    quantity: int
    entry_price: float
    current_price: float
    stop_loss: float
    target: float
    unrealized_pnl: float
    unrealized_pnl_pct: float
    slippage_cost: float
    brokerage_cost: float
    status: str = Field(default="OPEN", description="'OPEN', 'CLOSED'")
    segment: str = Field(default="EQUITY", description="'EQUITY' or 'FNO'")
    strategy_name: Optional[str] = Field(default="AI_AUTO_TRADE", description="Source of trade: AI_AUTO_TRADE or MANUAL")
    exit_price: Optional[float] = None
    realized_pnl: Optional[float] = None
    exit_reason: Optional[str] = None # 'TARGET_HIT', 'STOP_LOSS_HIT', 'MANUAL_CLOSE', 'EMERGENCY_STOP'
    opened_at: datetime = Field(default_factory=datetime.utcnow)
    closed_at: Optional[datetime] = None

class PaperTradingSummary(BaseModel):
    virtual_capital: float = 500000.0
    available_balance: float
    invested_capital: float
    today_realized_pnl: float
    unrealized_pnl: float
    open_positions: List[PaperPosition]
    total_paper_trades: int
    winning_trades: int
    losing_trades: int
    win_rate: float
