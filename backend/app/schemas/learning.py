from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from datetime import datetime

class StrategyPerformanceInsight(BaseModel):
    strategy_name: str
    total_trades: int
    win_rate: float
    profit_factor: float
    net_pnl: float
    best_market_regime: str
    worst_market_regime: str
    recommended_action: str

class RegimePerformance(BaseModel):
    regime: str # 'TRENDING_BULLISH', 'TRENDING_BEARISH', 'CHOPPY_RANGING', 'HIGH_VOLATILITY'
    total_trades: int
    win_rate: float
    avg_pnl: float
    success_index: float # 0 - 100

class AIHistoricalLearningReport(BaseModel):
    overall_health_score: int = Field(ge=0, le=100)
    top_performing_strategy: str
    most_profitable_regime: str
    key_findings: List[str]
    adaptive_recommendations: List[str]
    strategy_breakdown: List[StrategyPerformanceInsight]
    regime_breakdown: List[RegimePerformance]
    generated_at: datetime = Field(default_factory=datetime.utcnow)
