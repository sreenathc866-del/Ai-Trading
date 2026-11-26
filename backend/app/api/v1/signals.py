from fastapi import APIRouter, HTTPException, Query
from typing import Optional
from app.services.broker.instruments import get_symbol_meta
from app.services.broker.angel_one import angel_broker
from app.services.technical.engine import technical_engine
from app.services.ai.orchestrator import ai_service
from app.schemas.signal import AISignalEvaluation

router = APIRouter()

@router.get("/evaluate/{symbol}", response_model=AISignalEvaluation)
async def evaluate_stock_with_ai(
    symbol: str,
    interval: str = Query("FIFTEEN_MINUTE", description="ONE_MINUTE, FIVE_MINUTE, FIFTEEN_MINUTE, ONE_HOUR, ONE_DAY"),
    provider: Optional[str] = Query(None, description="'gemini' or 'openai'")
):
    """
    Feeds technical indicator data into Google Gemini (or OpenAI) to evaluate
    the trading setup, score setup quality (0-100), and determine exact stop-loss and targets.
    """
    meta = get_symbol_meta(symbol)
    if not meta:
        raise HTTPException(status_code=404, detail=f"Stock symbol '{symbol}' not found.")

    # 1. Fetch historical candles
    df = angel_broker.get_historical_data(
        symbol=symbol,
        token=meta["token"],
        exchange=meta["exchange"],
        interval=interval
    )

    # 2. Run numerical technical diagnostic
    tech_data = technical_engine.analyze_stock(symbol, df)

    # 3. AI Evaluation & Post-validation
    evaluation = ai_service.evaluate(tech_data, preferred_provider=provider)
    return evaluation
