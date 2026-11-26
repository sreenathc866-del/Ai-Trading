from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime

class Candle(BaseModel):
    timestamp: datetime
    open: float
    high: float
    low: float
    close: float
    volume: int

class StockQuote(BaseModel):
    symbol: str
    token: str
    exchange: str = "NSE"
    ltp: float
    open: float
    high: float
    low: float
    close: float
    change: float
    percent_change: float
    volume: int
    trend: str = "NEUTRAL"
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class HistoricalDataRequest(BaseModel):
    symbol: str
    token: str
    exchange: str = "NSE"
    interval: str = "FIFTEEN_MINUTE" # ONE_MINUTE, FIVE_MINUTE, FIFTEEN_MINUTE, ONE_HOUR, ONE_DAY
    from_date: str # YYYY-MM-DD HH:MM
    to_date: str   # YYYY-MM-DD HH:MM

class ScannerFilter(BaseModel):
    symbols: Optional[List[str]] = None
    min_volume: Optional[int] = 50000
    min_price: Optional[float] = 100.0
    max_price: Optional[float] = 10000.0
    trend_filter: Optional[str] = "ALL" # ALL, BULLISH, BEARISH
