from abc import ABC, abstractmethod
from typing import Dict, Any
from app.schemas.signal import AISignalEvaluation

class BaseAIProvider(ABC):
    """
    Abstract AI Provider interface supporting Google Gemini and OpenAI.
    Enforces structured JSON evaluation and strict validation.
    """

    @abstractmethod
    def evaluate_setup(self, technical_data: Dict[str, Any]) -> AISignalEvaluation:
        """
        Takes technical indicators, market structure, candlestick patterns,
        and returns a validated AISignalEvaluation object.
        """
        pass
