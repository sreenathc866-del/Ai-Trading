from fastapi import APIRouter, HTTPException, Query
from app.services.broker.instruments import get_symbol_meta
from app.services.broker.angel_one import angel_broker
from app.services.technical.engine import technical_engine

router = APIRouter()

@router.get("/analyze/{symbol}")
async def analyze_stock_technicals(
    symbol: str,
    interval: str = Query("FIFTEEN_MINUTE", description="ONE_MINUTE, FIVE_MINUTE, FIFTEEN_MINUTE, ONE_HOUR, ONE_DAY")
):
    """
    Computes all numerical technical indicators, candlestick pattern detection,
    support/resistance levels, and market trend structures for the specified stock.
    """
    meta = get_symbol_meta(symbol)
    if not meta:
        raise HTTPException(status_code=404, detail=f"Stock symbol '{symbol}' not recognized.")

    # Fetch candles from broker / generator
    df = angel_broker.get_historical_data(
        symbol=symbol,
        token=meta["token"],
        exchange=meta["exchange"],
        interval=interval
    )

    try:
        analysis_result = technical_engine.analyze_stock(symbol, df)
        return analysis_result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Technical analysis computation error: {str(e)}")
