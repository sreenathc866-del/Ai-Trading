from typing import Dict, Any, List
import pandas as pd
from app.services.technical.indicators import TechnicalIndicators
from app.services.technical.candlestick import CandlestickPatternRecognizer
from app.services.technical.structure import MarketStructureAnalyzer

class MultiTimeframeAnalysisEngine:
    """
    Orchestrates multi-timeframe analysis across 5m, 15m, 1h, and Daily charts.
    - 1-hour / Daily defines primary market trend.
    - 15-minute defines structural setup and key levels.
    - 5-minute identifies precise entry trigger and risk boundaries.
    """

    @classmethod
    def analyze_stock(cls, symbol: str, candle_df: pd.DataFrame) -> Dict[str, Any]:
        """
        Executes full technical diagnostic on candle DataFrame.
        """
        if len(candle_df) < 20:
            raise ValueError(f"Insufficient candle data for {symbol} (minimum 20 bars required)")

        # 1. Apply Technical Indicators
        df_indicators = TechnicalIndicators.apply_all_indicators(candle_df)
        latest = df_indicators.iloc[-1]

        # 2. Candlestick Patterns
        patterns = CandlestickPatternRecognizer.analyze_patterns(candle_df)

        # 3. Market Structure & S/R
        levels = MarketStructureAnalyzer.calculate_support_resistance(candle_df)
        structure = MarketStructureAnalyzer.evaluate_trend_structure(candle_df)

        # 4. Multi-Indicator Alignment Check
        bullish_score = 0
        reasons = []

        # EMA Trend
        if latest['close'] > latest['ema_20']:
            bullish_score += 20
            reasons.append("Price holding above 20 EMA")
        if latest['ema_20'] > latest['ema_50']:
            bullish_score += 15
            reasons.append("20 EMA above 50 EMA (bullish alignment)")

        # RSI Momentum
        if 50 <= latest['rsi'] <= 68:
            bullish_score += 20
            reasons.append(f"RSI bullish momentum ({round(latest['rsi'], 1)}) with non-overbought runway")
        elif latest['rsi'] > 70:
            reasons.append(f"RSI overbought caution ({round(latest['rsi'], 1)})")
        elif latest['rsi'] < 30:
            reasons.append(f"RSI oversold ({round(latest['rsi'], 1)})")

        # MACD
        if latest['macd'] > latest['macd_signal']:
            bullish_score += 15
            reasons.append("MACD histogram positive and expanding")

        # Volume confirmation
        if latest['volume'] > latest['vol_sma_20']:
            bullish_score += 15
            reasons.append("Volume exceeds 20-period moving average")

        # Candlestick pattern impact
        for p in patterns:
            if p['bias'] == 'BULLISH':
                bullish_score += 15
                reasons.append(f"Pattern confirmation: {p['pattern']}")
            elif p['bias'] == 'BEARISH':
                bullish_score -= 15
                reasons.append(f"Bearish warning: {p['pattern']}")

        # Primary technical bias
        if bullish_score >= 65:
            technical_bias = "BULLISH"
        elif bullish_score <= 35:
            technical_bias = "BEARISH"
        else:
            technical_bias = "NEUTRAL"

        # Extract recent candles for AI price action & graph analysis
        recent_bars = []
        try:
            subset = candle_df.tail(15)
            for idx, row in subset.iterrows():
                recent_bars.append({
                    "timestamp": str(row.get("timestamp", idx)),
                    "open": round(float(row["open"]), 2),
                    "high": round(float(row["high"]), 2),
                    "low": round(float(row["low"]), 2),
                    "close": round(float(row["close"]), 2),
                    "volume": int(row["volume"])
                })
        except Exception:
            recent_bars = []

        return {
            "symbol": symbol,
            "ltp": round(float(latest['close']), 2),
            "technical_bias": technical_bias,
            "alignment_score": min(max(bullish_score, 0), 100),
            "recent_candles": recent_bars,
            "indicators": {
                "rsi": round(float(latest['rsi']), 2),
                "ema_9": round(float(latest['ema_9']), 2),
                "ema_20": round(float(latest['ema_20']), 2),
                "ema_50": round(float(latest['ema_50']), 2),
                "ema_200": round(float(latest['ema_200']), 2) if not pd.isna(latest['ema_200']) else None,
                "atr": round(float(latest['atr']), 2),
                "bb_upper": round(float(latest['bb_upper']), 2),
                "bb_lower": round(float(latest['bb_lower']), 2),
                "vwap": round(float(latest['vwap']), 2)
            },
            "market_structure": structure,
            "support_resistance": levels,
            "candlestick_patterns": patterns,
            "technical_reasons": reasons
        }

technical_engine = MultiTimeframeAnalysisEngine()
