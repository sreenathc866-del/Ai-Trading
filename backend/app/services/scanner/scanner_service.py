import logging
from typing import List, Dict, Any
from app.services.broker.instruments import NSE_STOCKS_REGISTRY
from app.services.broker.angel_one import angel_broker
from app.schemas.market import StockQuote

logger = logging.getLogger(__name__)

class MarketScannerService:
    """
    Scans tracked Indian stocks & indices.
    Calculates intraday movement, volume characteristics, and trend states.
    """

    def __init__(self):
        self.broker = angel_broker

    def scan_markets(self, symbols: List[str] = None) -> List[StockQuote]:
        """
        Scans a list of symbols and returns structured quotes with trend classifications.
        """
        targets = symbols or [s for s, m in NSE_STOCKS_REGISTRY.items() if not m.get("is_index")]
        results = []

        for symbol in targets:
            meta = NSE_STOCKS_REGISTRY.get(symbol.upper(), {"token": "0", "exchange": "NSE"})
            raw_quote = self.broker.get_quote(symbol, meta["token"], meta["exchange"])

            ltp = raw_quote.get("ltp", 0.0)
            open_p = raw_quote.get("open", ltp)
            high_p = raw_quote.get("high", ltp)
            low_p = raw_quote.get("low", ltp)
            close_p = raw_quote.get("close", ltp)
            volume = raw_quote.get("volume", 0)

            change = round(ltp - close_p, 2)
            pct_change = round((change / close_p * 100), 2) if close_p else 0.0

            # Trend classification based on intraday price location relative to high-low range
            range_span = high_p - low_p
            if range_span > 0:
                pos = (ltp - low_p) / range_span
                if pos > 0.70 and pct_change > 0.3:
                    trend = "BULLISH"
                elif pos < 0.30 and pct_change < -0.3:
                    trend = "BEARISH"
                else:
                    trend = "NEUTRAL"
            else:
                trend = "NEUTRAL"

            results.append(
                StockQuote(
                    symbol=symbol,
                    token=meta["token"],
                    exchange=meta["exchange"],
                    ltp=ltp,
                    open=open_p,
                    high=high_p,
                    low=low_p,
                    close=close_p,
                    change=change,
                    percent_change=pct_change,
                    volume=volume,
                    trend=trend
                )
            )

        return results

market_scanner_service = MarketScannerService()
