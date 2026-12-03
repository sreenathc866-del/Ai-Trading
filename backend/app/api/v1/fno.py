from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import Optional
from app.services.broker.fno_engine import fno_engine

router = APIRouter()


class FnoRiskLimitRequest(BaseModel):
    max_loss_inr: float
    profit_target_inr: Optional[float] = None
    auto_trade_active: Optional[bool] = None
    execution_mode: Optional[str] = None
    max_capital_inr: Optional[float] = None


class FnoSpreadOrderRequest(BaseModel):
    index_name: str = "NIFTY"
    expiry: str
    strategy_name: str = "BULL_CALL_SPREAD"
    buy_symbol: str
    sell_symbol: str
    net_entry_premium: float
    stop_loss_premium: float
    target_premium: float
    lots: int = 1
    lot_size: int = 75


class FnoSingleOrderRequest(BaseModel):
    symbol: str
    direction: str = "BUY"
    entry_price: float
    stop_loss: float
    target: float
    lots: int = 1
    lot_size: int = 75


class FnoAutoTradeRequest(BaseModel):
    index_name: str = "NIFTY"
    max_loss_inr: Optional[float] = None
    profit_target_inr: Optional[float] = None
    max_capital_inr: Optional[float] = None
    allow_risky_day: bool = False


@router.get("/chain")
async def get_option_chain(
    index: str = Query("NIFTY", description="NIFTY or BANKNIFTY"),
    expiry: Optional[str] = Query(None, description="Expiry date string e.g. 04DEC2026"),
):
    return fno_engine.get_option_chain(index_name=index, expiry=expiry)


@router.get("/ai-spread")
async def get_ai_spread_signal(
    index: str = Query("NIFTY", description="NIFTY or BANKNIFTY"),
    expiry: Optional[str] = Query(None),
):
    return fno_engine.get_ai_spread_signal(index_name=index, expiry=expiry)


@router.get("/summary")
async def get_fno_summary():
    fno_engine.monitor_positions()
    return fno_engine.get_summary()


@router.post("/risk-limit")
async def set_fno_risk_limit(req: FnoRiskLimitRequest):
    return fno_engine.set_risk_limits(
        max_loss_inr=req.max_loss_inr,
        profit_target_inr=req.profit_target_inr,
        auto_trade_active=req.auto_trade_active,
        execution_mode=req.execution_mode,
        max_capital_inr=req.max_capital_inr,
    )


@router.post("/spread-order")
async def place_fno_spread_order(req: FnoSpreadOrderRequest):
    try:
        return fno_engine.place_spread_order(
            index_name=req.index_name,
            expiry=req.expiry,
            strategy_name=req.strategy_name,
            buy_symbol=req.buy_symbol,
            sell_symbol=req.sell_symbol,
            net_entry_premium=req.net_entry_premium,
            stop_loss_premium=req.stop_loss_premium,
            target_premium=req.target_premium,
            lots=req.lots,
            lot_size=req.lot_size,
            source="MANUAL",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/order")
async def place_fno_single_order(req: FnoSingleOrderRequest):
    try:
        return fno_engine.place_single_order(
            symbol=req.symbol,
            direction=req.direction,
            entry_price=req.entry_price,
            stop_loss=req.stop_loss,
            target=req.target,
            lots=req.lots,
            lot_size=req.lot_size,
            source="MANUAL",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/close/{position_id}")
async def close_fno_position(position_id: str, exit_price: Optional[float] = Query(None)):
    try:
        return fno_engine.close_position(position_id, exit_price=exit_price, reason="MANUAL_CLOSE")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/exit-all")
async def exit_all_fno_positions():
    return fno_engine.exit_all_positions(reason="MANUAL_EXIT_ALL")


@router.post("/approve-risk-day")
async def approve_fno_risk_day():
    return fno_engine.approve_risk_day()


@router.post("/auto-trade")
async def trigger_fno_auto_trade(req: Optional[FnoAutoTradeRequest] = None):
    try:
        return fno_engine.trigger_auto_trade(
            index_name=req.index_name if req else "NIFTY",
            max_loss_inr=req.max_loss_inr if req else None,
            profit_target_inr=req.profit_target_inr if req else None,
            max_capital_inr=req.max_capital_inr if req else None,
            allow_risky_day=req.allow_risky_day if req else False,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"F&O execution error: {e}")
