import json
import logging
import os
from typing import Dict, Any
from app.config import settings
from app.schemas.signal import AISignalEvaluation
from app.services.ai.base import BaseAIProvider

logger = logging.getLogger(__name__)

GEMINI_SYSTEM_PROMPT = """
You are a senior quantitative risk manager and professional Indian stock market trader specializing in technical price action and chart graph analysis for NSE/BSE equities.
Analyze the provided candlestick price action graph data (recent OHLCV candles), key support/resistance levels, trend structures, and multi-indicator values.

RULES THAT MUST NEVER BE BROKEN:
1. Never force a trade. If setup is uncertain, choppy, or indicators conflict, return signal: "NO_TRADE" or "WAIT" with action: "PASS".
2. Never promise guaranteed profits or 90% accuracy. Prioritize capital protection over frequency.
3. Every BUY or SELL must have exact Entry, Stop-Loss, Target, and a Minimum Risk-Reward Ratio of 1:2.
4. Explain specific technical chart reasons (e.g., higher highs, EMA bounce, volume breakout, candlestick pattern) and explicit INVALIDATION CONDITIONS that cancel the trade.
5. Setup Quality Score is an integer from 0 to 100 based on confluence (90-100: Exceptional, 80-89: Good, 70-79: Watchlist, <70: No Trade).

Return ONLY valid JSON matching this exact structure:
{
  "symbol": "SYMBOL",
  "trend": "BULLISH" | "BEARISH" | "NEUTRAL",
  "signal": "BUY" | "SELL" | "HOLD" | "WAIT" | "NO_TRADE",
  "action": "EXECUTE_NOW" | "WAIT_FOR_ENTRY" | "PASS",
  "entry_price": 1000.0,
  "stop_loss": 980.0,
  "target": 1040.0,
  "risk_reward_ratio": 2.0,
  "setup_quality_score": 85,
  "reasons": ["Reason 1 based on chart graph", "Reason 2 based on indicators"],
  "invalidation_conditions": ["Condition that voids setup"],
  "market_condition": "TRENDING" | "CHOPPY" | "RANGE_BOUND" | "VOLATILE"
}
"""

class GeminiAIProvider(BaseAIProvider):
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY", "")
        self.model_name = "gemini-2.5-flash"
        self.model = None
        self._initialized = False
        self._init_client()

    def _init_client(self):
        if not self.api_key:
            self.api_key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY", "")
        if self.api_key:
            try:
                import google.generativeai as genai
                genai.configure(api_key=self.api_key)
                
                # Priority order: Highest efficiency & speed for live stock market execution
                candidates = [
                    "gemini-2.5-flash",
                    "gemini-2.5-flash-lite",
                    "gemini-2.0-flash",
                    "gemini-1.5-flash",
                    "gemini-1.5-pro"
                ]
                selected_model = None
                for c in candidates:
                    try:
                        m = genai.GenerativeModel(
                            model_name=c,
                            system_instruction=GEMINI_SYSTEM_PROMPT
                        )
                        selected_model = m
                        self.model_name = c
                        break
                    except Exception:
                        continue
                
                if selected_model:
                    self.model = selected_model
                    self._initialized = True
                    logger.info(f"Google Gemini initialized successfully with model {self.model_name}.")
                else:
                    self.model = genai.GenerativeModel(
                        model_name=self.model_name,
                        system_instruction=GEMINI_SYSTEM_PROMPT
                    )
                    self._initialized = True
            except Exception as e:
                logger.error(f"Failed to initialize Gemini API: {e}")

    def evaluate_setup(self, technical_data: Dict[str, Any]) -> AISignalEvaluation:
        symbol = technical_data.get("symbol", "UNKNOWN")
        ltp = technical_data.get("ltp", 1000.0)

        if not self._initialized:
            self._init_client()

        if self._initialized and self.api_key:
            try:
                prompt = (
                    f"Perform technical chart graph and momentum analysis on this Indian equity setup:\n"
                    f"{json.dumps(technical_data, indent=2)}\n\n"
                    f"Evaluate the candlestick price action, indicators, and structure to generate a high-conviction trade recommendation or wait recommendation."
                )
                response = self.model.generate_content(
                    prompt,
                    generation_config={"response_mime_type": "application/json"}
                )
                parsed = json.loads(response.text)
                return AISignalEvaluation(
                    symbol=parsed.get("symbol", symbol),
                    trend=parsed.get("trend", "NEUTRAL"),
                    signal=parsed.get("signal", "WAIT"),
                    action=parsed.get("action", "PASS"),
                    entry_price=float(parsed.get("entry_price", ltp)),
                    stop_loss=float(parsed.get("stop_loss", ltp * 0.98)),
                    target=float(parsed.get("target", ltp * 1.04)),
                    risk_reward_ratio=float(parsed.get("risk_reward_ratio", 2.0)),
                    setup_quality_score=int(parsed.get("setup_quality_score", 70)),
                    reasons=parsed.get("reasons", ["Gemini AI graph evaluation completed"]),
                    invalidation_conditions=parsed.get("invalidation_conditions", ["Break of key level"]),
                    market_condition=parsed.get("market_condition", "TRENDING"),
                    ai_provider="gemini"
                )
            except Exception as e:
                logger.error(f"Error invoking Gemini API: {e}. Falling back to quantitative evaluation.")

        # High-precision deterministic quantitative fallback
        return self._deterministic_evaluation(technical_data, provider="gemini-fallback")

    def _deterministic_evaluation(self, tech: Dict[str, Any], provider: str) -> AISignalEvaluation:
        symbol = tech.get("symbol", "UNKNOWN")
        ltp = float(tech.get("ltp", 1000.0))
        bias = tech.get("technical_bias", "NEUTRAL")
        score = int(tech.get("alignment_score", 50))
        indicators = tech.get("indicators", {})
        reasons = tech.get("technical_reasons", [])
        supports = tech.get("support_resistance", {}).get("support_levels", [ltp * 0.98])
        resistances = tech.get("support_resistance", {}).get("resistance_levels", [ltp * 1.04])

        atr = float(indicators.get("atr", ltp * 0.015))

        if bias == "BULLISH" and score >= 75:
            signal = "BUY"
            action = "WAIT_FOR_ENTRY"
            entry = ltp
            calc_sl = round(float(supports[0]) - (atr * 0.5), 2) if supports else round(ltp - (atr * 1.5), 2)
            stop_loss = min(calc_sl, round(ltp - (atr * 1.0), 2))
            risk = max(entry - stop_loss, 0.05 * entry)
            target = round(entry + (risk * 2.2), 2)
            rrr = round((target - entry) / (risk + 1e-9), 2)
            quality_score = min(score + 5, 95)
            invalidation = [
                f"Close below support at ₹{stop_loss}",
                "RSI drops below 48 with volume divergence"
            ]
        elif bias == "BEARISH" and score <= 35:
            signal = "SELL"
            action = "WAIT_FOR_ENTRY"
            entry = ltp
            calc_sl = round(float(resistances[0]) + (atr * 0.5), 2) if resistances else round(ltp + (atr * 1.5), 2)
            stop_loss = max(calc_sl, round(ltp + (atr * 1.0), 2))
            risk = max(stop_loss - entry, 0.05 * entry)
            target = round(entry - (risk * 2.2), 2)
            rrr = round((entry - target) / (risk + 1e-9), 2)
            quality_score = min(85, 100 - score)
            invalidation = [
                f"Close above resistance at ₹{stop_loss}",
                "Bullish reversal candle breaking 20 EMA"
            ]
        else:
            signal = "NO_TRADE"
            action = "PASS"
            entry = ltp
            stop_loss = round(ltp * 0.98, 2)
            target = round(ltp * 1.04, 2)
            rrr = 2.0
            quality_score = score
            invalidation = ["Consolidation range holds without high-volume breakout"]

        return AISignalEvaluation(
            symbol=symbol,
            trend=bias,
            signal=signal,
            action=action,
            entry_price=entry,
            stop_loss=stop_loss,
            target=target,
            risk_reward_ratio=rrr,
            setup_quality_score=quality_score,
            reasons=reasons or ["Price conforming to primary market trend"],
            invalidation_conditions=invalidation,
            market_condition="TRENDING" if bias != "NEUTRAL" else "CHOPPY",
            ai_provider=provider
        )

gemini_ai_provider = GeminiAIProvider()
