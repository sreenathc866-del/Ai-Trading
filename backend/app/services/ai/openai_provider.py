import json
import logging
from typing import Dict, Any
from app.config import settings
from app.schemas.signal import AISignalEvaluation
from app.services.ai.base import BaseAIProvider
from app.services.ai.gemini_provider import gemini_ai_provider

logger = logging.getLogger(__name__)

class OpenAIProvider(BaseAIProvider):
    def __init__(self):
        self.api_key = settings.OPENAI_API_KEY
        self.model_name = "gpt-4o-mini"
        self._initialized = False

        if self.api_key:
            try:
                import openai
                self.client = openai.OpenAI(api_key=self.api_key)
                self._initialized = True
            except Exception as e:
                logger.error(f"Failed to initialize OpenAI client: {e}")

    def evaluate_setup(self, technical_data: Dict[str, Any]) -> AISignalEvaluation:
        if self._initialized and self.api_key:
            try:
                response = self.client.chat.completions.create(
                    model=self.model_name,
                    messages=[
                        {
                            "role": "system",
                            "content": "You are a quantitative trading evaluator. Evaluate the setup and return JSON matching the schema."
                        },
                        {
                            "role": "user",
                            "content": f"Dataset: {json.dumps(technical_data)}"
                        }
                    ],
                    response_format={"type": "json_object"}
                )
                parsed = json.loads(response.choices[0].message.content)
                return AISignalEvaluation(
                    symbol=parsed.get("symbol", technical_data.get("symbol")),
                    trend=parsed.get("trend", "NEUTRAL"),
                    signal=parsed.get("signal", "WAIT"),
                    action=parsed.get("action", "PASS"),
                    entry_price=float(parsed.get("entry_price", technical_data.get("ltp"))),
                    stop_loss=float(parsed.get("stop_loss")),
                    target=float(parsed.get("target")),
                    risk_reward_ratio=float(parsed.get("risk_reward_ratio", 2.0)),
                    setup_quality_score=int(parsed.get("setup_quality_score", 70)),
                    reasons=parsed.get("reasons", []),
                    invalidation_conditions=parsed.get("invalidation_conditions", []),
                    market_condition=parsed.get("market_condition", "CHOPPY"),
                    ai_provider="openai"
                )
            except Exception as e:
                logger.error(f"OpenAI evaluation failed: {e}. Falling back to default provider.")

        # Fallback to deterministic evaluation
        return gemini_ai_provider._deterministic_evaluation(technical_data, provider="openai-fallback")

openai_ai_provider = OpenAIProvider()
