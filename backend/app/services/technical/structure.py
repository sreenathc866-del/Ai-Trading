from typing import List, Dict, Any, Tuple
import pandas as pd
import numpy as np

class MarketStructureAnalyzer:
    """
    Identifies dynamic Support and Resistance zones, swing pivots (HH/HL/LH/LL),
    consolidation boundaries, and breakout levels.
    """

    @staticmethod
    def identify_pivots(df: pd.DataFrame, window: int = 5) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Locates swing highs and swing lows using local extrema.
        """
        highs = []
        lows = []

        if len(df) < window * 2 + 1:
            return highs, lows

        for i in range(window, len(df) - window):
            current_high = df['high'].iloc[i]
            current_low = df['low'].iloc[i]

            is_pivot_high = all(current_high >= df['high'].iloc[i - j] for j in range(1, window + 1)) and \
                            all(current_high > df['high'].iloc[i + j] for j in range(1, window + 1))
            
            is_pivot_low = all(current_low <= df['low'].iloc[i - j] for j in range(1, window + 1)) and \
                           all(current_low < df['low'].iloc[i + j] for j in range(1, window + 1))

            if is_pivot_high:
                highs.append({
                    "index": i,
                    "price": round(current_high, 2),
                    "timestamp": df['timestamp'].iloc[i]
                })

            if is_pivot_low:
                lows.append({
                    "index": i,
                    "price": round(current_low, 2),
                    "timestamp": df['timestamp'].iloc[i]
                })

        return highs, lows

    @staticmethod
    def calculate_support_resistance(df: pd.DataFrame, tolerance_pct: float = 0.005) -> Dict[str, List[float]]:
        """
        Clusters pivot points into validated Support and Resistance price clusters.
        """
        highs, lows = MarketStructureAnalyzer.identify_pivots(df)
        all_pivot_prices = [p["price"] for p in highs] + [p["price"] for p in lows]

        if not all_pivot_prices:
            # Fallback to recent min/max
            return {
                "support_levels": [round(df['low'].min(), 2)],
                "resistance_levels": [round(df['high'].max(), 2)]
            }

        current_price = df['close'].iloc[-1]
        
        # Sort and cluster
        all_pivot_prices.sort()
        supports = [p for p in all_pivot_prices if p < current_price]
        resistances = [p for p in all_pivot_prices if p > current_price]

        # Top 3 key levels closest to current price
        key_supports = sorted(list(set(supports)), reverse=True)[:3]
        key_resistances = sorted(list(set(resistances)))[:3]

        return {
            "support_levels": key_supports if key_supports else [round(df['low'].tail(20).min(), 2)],
            "resistance_levels": key_resistances if key_resistances else [round(df['high'].tail(20).max(), 2)]
        }

    @staticmethod
    def evaluate_trend_structure(df: pd.DataFrame) -> Dict[str, Any]:
        """
        Determines Higher-High/Higher-Low (Uptrend) vs Lower-High/Lower-Low (Downtrend).
        """
        highs, lows = MarketStructureAnalyzer.identify_pivots(df)

        if len(highs) >= 2 and len(lows) >= 2:
            hh = highs[-1]["price"] > highs[-2]["price"]
            hl = lows[-1]["price"] > lows[-2]["price"]
            lh = highs[-1]["price"] < highs[-2]["price"]
            ll = lows[-1]["price"] < lows[-2]["price"]

            if hh and hl:
                structure = "UPTREND_HH_HL"
            elif lh and ll:
                structure = "DOWNTREND_LH_LL"
            else:
                structure = "CONSOLIDATION_RANGING"
        else:
            structure = "UNCERTAIN_INSUFFICIENT_PIVOTS"

        return {
            "market_structure": structure,
            "recent_swing_high": highs[-1]["price"] if highs else round(df['high'].max(), 2),
            "recent_swing_low": lows[-1]["price"] if lows else round(df['low'].min(), 2)
        }
