from typing import List, Dict, Any
import pandas as pd

class CandlestickPatternRecognizer:
    """
    Identifies high-probability candlestick reversal and continuation patterns.
    Note: As per trading rules, candlestick patterns are treated as confirmatory 
    evidence alongside indicators, not standalone entry triggers.
    """

    @staticmethod
    def analyze_patterns(df: pd.DataFrame) -> List[Dict[str, Any]]:
        """
        Scans the most recent candles (last 3 bars) for dominant patterns.
        """
        if len(df) < 5:
            return []

        patterns = []
        c0 = df.iloc[-1] # Current / most recent completed candle
        c1 = df.iloc[-2] # Previous candle
        c2 = df.iloc[-3] # 2 bars ago

        body0 = abs(c0['close'] - c0['open'])
        range0 = c0['high'] - c0['low'] + 1e-9
        body1 = abs(c1['close'] - c1['open'])
        range1 = c1['high'] - c1['low'] + 1e-9

        upper_wick0 = c0['high'] - max(c0['open'], c0['close'])
        lower_wick0 = min(c0['open'], c0['close']) - c0['low']

        # 1. Bullish Engulfing
        if c1['close'] < c1['open'] and c0['close'] > c0['open']:
            if c0['open'] <= c1['close'] and c0['close'] >= c1['open'] and body0 > body1 * 1.1:
                patterns.append({
                    "pattern": "BULLISH_ENGULFING",
                    "bias": "BULLISH",
                    "strength": "HIGH",
                    "description": "Bullish candle completely engulfs prior bearish body."
                })

        # 2. Bearish Engulfing
        if c1['close'] > c1['open'] and c0['close'] < c0['open']:
            if c0['open'] >= c1['close'] and c0['close'] <= c1['open'] and body0 > body1 * 1.1:
                patterns.append({
                    "pattern": "BEARISH_ENGULFING",
                    "bias": "BEARISH",
                    "strength": "HIGH",
                    "description": "Bearish candle completely engulfs prior bullish body."
                })

        # 3. Hammer (Bullish Reversal)
        if lower_wick0 >= 2 * body0 and upper_wick0 <= body0 * 0.3:
            patterns.append({
                "pattern": "HAMMER",
                "bias": "BULLISH",
                "strength": "MEDIUM",
                "description": "Long lower shadow with small upper body, showing strong dip absorption."
            })

        # 4. Shooting Star (Bearish Reversal)
        if upper_wick0 >= 2 * body0 and lower_wick0 <= body0 * 0.3:
            patterns.append({
                "pattern": "SHOOTING_STAR",
                "bias": "BEARISH",
                "strength": "MEDIUM",
                "description": "Long upper shadow with small lower body, showing price rejection at highs."
            })

        # 5. Doji (Indecision)
        if body0 <= range0 * 0.10:
            patterns.append({
                "pattern": "DOJI",
                "bias": "NEUTRAL",
                "strength": "LOW",
                "description": "Virtually equal open and close, signaling market indecision."
            })

        # 6. Marubozu (Strong Momentum)
        if body0 >= range0 * 0.85:
            bias = "BULLISH" if c0['close'] > c0['open'] else "BEARISH"
            patterns.append({
                "pattern": f"{bias}_MARUBOZU",
                "bias": bias,
                "strength": "HIGH",
                "description": f"Dominant {bias.lower()} body with negligible wicks, indicating one-sided momentum."
            })

        return patterns
