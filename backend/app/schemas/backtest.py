from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime

class BacktestRequest(BaseModel):
    symbol: str = "RELIANCE"
    timeframe: str = "FIFTEEN_MINUTE"
    strategy_name: str = "EMA_MOMENTUM_CONFLUENCE"
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    initial_capital: float = 500000.0
    risk_per_trade_pct: float = 0.5 # 0.5% capital risk
    min_risk_reward_ratio: float = 2.0
    include_costs: bool = True # Slippage and brokerage

class BacktestTradeRecord(BaseModel):
    trade_id: int
    symbol: str
    direction: str
    entry_time: str
    exit_time: str
    entry_price: float
    exit_price: float
    quantity: int
    stop_loss: float
    target: float
    gross_pnl: float
    net_pnl: float
    return_pct: float
    exit_reason: str # 'TARGET_HIT', 'STOP_LOSS_HIT'

class BacktestPerformanceReport(BaseModel):
    symbol: str
    strategy_name: str
    timeframe: str
    initial_capital: float
    final_capital: float
    net_profit: float
    return_on_capital_pct: float
    total_trades: int
    winning_trades: int
    losing_trades: int
    win_rate: float
    profit_factor: float
    max_drawdown_pct: float
    sharpe_ratio: float
    avg_win_trade: float
    avg_loss_trade: float
    total_transaction_costs: float
    trades: List[BacktestTradeRecord]
