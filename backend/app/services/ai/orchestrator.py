import logging
from typing import Dict, Any, Optional
from app.config import settings
from app.schemas.signal import AISignalEvaluation
from app.services.ai.gemini_provider import gemini_ai_provider
from app.services.ai.openai_provider import openai_ai_provider

logger = logging.getLogger(__name__)

class AIServiceManager:
    """
    Orchestrates AI analysis with provider selection (Gemini vs OpenAI)
    and strictly validates the signal against non-negotiable quantitative rules.
    """

    @classmethod
    def evaluate(cls, technical_data: Dict[str, Any], preferred_provider: Optional[str] = None) -> AISignalEvaluation:
        provider_name = preferred_provider or settings.AI_PROVIDER
        
        if provider_name.lower() == "openai":
            evaluation = openai_ai_provider.evaluate_setup(technical_data)
        else:
            evaluation = gemini_ai_provider.evaluate_setup(technical_data)

        # Post-AI Quantitative Sanity Validation (Rule: AI must never bypass risk limits)
        cls._validate_and_sanitize(evaluation)
        return evaluation

    @staticmethod
    def _validate_and_sanitize(evaluation: AISignalEvaluation):
        """
        Enforces quantitative sanity check & realistic NSE intraday bounds on AI parameters:
        - Stop-Loss clamped to realistic intraday range: 0.30% to 0.65% from entry
        - Target clamped to achievable intraday range: 0.65% to 1.30% from entry (min 1:2.0 R:R)
        """
        entry = float(evaluation.entry_price or 0.0)
        if entry <= 0:
            return

        min_sl_dist = entry * 0.0030
        max_sl_dist = entry * 0.0065
        max_tgt_dist = entry * 0.0130

        # Directional Stop-Loss & Realistic Intraday Target Sanity
        if evaluation.signal == "BUY":
            raw_risk = entry - evaluation.stop_loss if evaluation.stop_loss < entry else (entry * 0.0045)
            risk = min(max(raw_risk, min_sl_dist), max_sl_dist)
            evaluation.stop_loss = round(entry - risk, 2)

            raw_reward = evaluation.target - entry if evaluation.target > entry else (risk * 2.05)
            max_realistic_reward = min(risk * 2.3, max_tgt_dist)
            reward = min(max(raw_reward, risk * 2.0), max_realistic_reward)
            # Ensure target still maintains >= 2.0 R:R if capped by max_tgt_dist
            if reward < risk * 2.0:
                risk = round(reward / 2.0, 2)
                evaluation.stop_loss = round(entry - risk, 2)
            evaluation.target = round(entry + reward, 2)
            evaluation.risk_reward_ratio = round((evaluation.target - entry) / (risk + 1e-9), 2)

        elif evaluation.signal == "SELL":
            raw_risk = evaluation.stop_loss - entry if evaluation.stop_loss > entry else (entry * 0.0045)
            risk = min(max(raw_risk, min_sl_dist), max_sl_dist)
            evaluation.stop_loss = round(entry + risk, 2)

            raw_reward = entry - evaluation.target if evaluation.target < entry else (risk * 2.05)
            max_realistic_reward = min(risk * 2.3, max_tgt_dist)
            reward = min(max(raw_reward, risk * 2.0), max_realistic_reward)
            if reward < risk * 2.0:
                risk = round(reward / 2.0, 2)
                evaluation.stop_loss = round(entry + risk, 2)
            evaluation.target = round(entry - reward, 2)
            evaluation.risk_reward_ratio = round((entry - evaluation.target) / (risk + 1e-9), 2)

        # Minimum Setup Quality Score
        if evaluation.setup_quality_score < 70 and evaluation.signal in ["BUY", "SELL"]:
            evaluation.signal = "WAIT"
            evaluation.action = "PASS"
            evaluation.reasons.append(f"Downgraded: Setup Quality Score ({evaluation.setup_quality_score}) below entry threshold.")

ai_service = AIServiceManager()
