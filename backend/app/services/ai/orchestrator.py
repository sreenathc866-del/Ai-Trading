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
        Enforces quantitative sanity check on AI generated parameters:
        ensures stop-loss and target directions are mathematically sound and
        risk-reward ratio meets the minimum required 1:2.0 standard.
        """
        # Directional Stop-Loss & Target Sanity
        if evaluation.signal == "BUY":
            if evaluation.stop_loss >= evaluation.entry_price:
                evaluation.stop_loss = round(evaluation.entry_price * 0.985, 2)
            risk = evaluation.entry_price - evaluation.stop_loss
            if evaluation.target <= evaluation.entry_price or round((evaluation.target - evaluation.entry_price) / (risk + 1e-9), 2) < 2.0:
                evaluation.target = round(evaluation.entry_price + (risk * 2.1), 2)
            evaluation.risk_reward_ratio = round((evaluation.target - evaluation.entry_price) / (risk + 1e-9), 2)

        elif evaluation.signal == "SELL":
            if evaluation.stop_loss <= evaluation.entry_price:
                evaluation.stop_loss = round(evaluation.entry_price * 1.015, 2)
            risk = evaluation.stop_loss - evaluation.entry_price
            if evaluation.target >= evaluation.entry_price or round((evaluation.entry_price - evaluation.target) / (risk + 1e-9), 2) < 2.0:
                evaluation.target = round(evaluation.entry_price - (risk * 2.1), 2)
            evaluation.risk_reward_ratio = round((evaluation.entry_price - evaluation.target) / (risk + 1e-9), 2)

        # Minimum Setup Quality Score
        if evaluation.setup_quality_score < 70 and evaluation.signal in ["BUY", "SELL"]:
            evaluation.signal = "WAIT"
            evaluation.action = "PASS"
            evaluation.reasons.append(f"Downgraded: Setup Quality Score ({evaluation.setup_quality_score}) below entry threshold.")

ai_service = AIServiceManager()
