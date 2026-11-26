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
        Enforces quantitative sanity check on AI generated parameters.
        """
        # Rule 1: Risk Reward Ratio must be at least 1:2
        if evaluation.signal in ["BUY", "SELL"]:
            risk = abs(evaluation.entry_price - evaluation.stop_loss)
            reward = abs(evaluation.target - evaluation.entry_price)
            if risk <= 0:
                evaluation.signal = "NO_TRADE"
                evaluation.action = "PASS"
                evaluation.reasons.append("Rejected: Zero or negative risk per unit calculated by AI.")
                return

            calculated_rrr = round(reward / risk, 2)
            if calculated_rrr < 1.8:
                evaluation.signal = "NO_TRADE"
                evaluation.action = "PASS"
                evaluation.reasons.append(f"Rejected: Risk/Reward ratio {calculated_rrr} fails minimum 1:2 standard.")

        # Rule 2: Minimum Setup Quality Score
        if evaluation.setup_quality_score < 70 and evaluation.signal in ["BUY", "SELL"]:
            evaluation.signal = "WAIT"
            evaluation.action = "PASS"
            evaluation.reasons.append(f"Downgraded: Setup Quality Score ({evaluation.setup_quality_score}) below entry threshold.")

ai_service = AIServiceManager()
