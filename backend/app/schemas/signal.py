from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime

class AISignalEvaluation(BaseModel):
    symbol: str
    trend: str = Field(description="BULLISH, BEARISH, or NEUTRAL")
    signal: str = Field(description="BUY, SELL, HOLD, WAIT, or NO_TRADE")
    action: str = Field(description="EXECUTE_NOW, WAIT_FOR_ENTRY, or PASS")
    entry_price: float
    stop_loss: float
    target: float
    risk_reward_ratio: float
    setup_quality_score: int = Field(ge=0, le=100, description="Confidence quality score 0-100")
    reasons: List[str]
    invalidation_conditions: List[str]
    market_condition: str = Field(description="TRENDING, CHOPPY, RANGE_BOUND, or VOLATILE")
    ai_provider: str = Field(default="gemini")
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class AIAnalysisRequest(BaseModel):
    symbol: str
    interval: Optional[str] = "FIFTEEN_MINUTE"
    preferred_provider: Optional[str] = None # "gemini" or "openai"
