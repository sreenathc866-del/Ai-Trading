from fastapi import APIRouter, HTTPException
from app.schemas.backtest import BacktestRequest, BacktestPerformanceReport
from app.services.backtest.engine import backtest_engine

router = APIRouter()

@router.post("/run", response_model=BacktestPerformanceReport)
async def run_historical_backtest(req: BacktestRequest):
    """
    Executes a walk-forward historical strategy backtest with strict risk limits,
    slippage (0.05%), and exchange transaction fees.
    """
    try:
        report = backtest_engine.run_backtest(req)
        return report
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Backtest execution failed: {str(e)}")
