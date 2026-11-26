from fastapi import APIRouter, HTTPException, Query
from app.schemas.risk import PositionSizingRequest, PositionSizingResponse, CircuitBreakerStatus, TrailingStopRequest
from app.services.risk.engine import risk_engine

router = APIRouter()

@router.post("/calculate-size", response_model=PositionSizingResponse)
async def calculate_position_sizing(req: PositionSizingRequest):
    """
    Computes exact trade quantity, risk per unit, and total exposure 
    based strictly on the non-negotiable 0.5% capital risk formula.
    """
    return risk_engine.calculate_position_size(
        symbol=req.symbol,
        direction=req.direction,
        entry_price=req.entry_price,
        stop_loss=req.stop_loss,
        target=req.target,
        capital=req.account_capital
    )

@router.get("/circuit-breaker", response_model=CircuitBreakerStatus)
async def get_circuit_breaker_status(capital: float = Query(500000.0, description="Total portfolio capital")):
    """
    Returns current circuit breaker state, daily drawdown status, and max open positions check.
    """
    return risk_engine.check_circuit_breakers(current_capital=capital)

@router.post("/emergency-stop")
async def toggle_emergency_stop(active: bool = Query(..., description="Set True to engage kill switch, False to reset")):
    """
    Toggles the master emergency kill-switch. Halts all automated execution immediately.
    """
    risk_engine.set_emergency_stop(active)
    return {
        "emergency_stop": active,
        "message": "EMERGENCY KILL SWITCH ENGAGED. All trade execution is halted." if active else "Emergency stop disengaged."
    }

@router.post("/calculate-trailing-stop")
async def calculate_trailing_stop(req: TrailingStopRequest):
    """
    Calculates updated ratcheted trailing stop price.
    """
    updated_stop = risk_engine.calculate_trailing_stop(
        direction=req.direction,
        entry_price=req.entry_price,
        current_price=req.current_price,
        current_stop_loss=req.current_stop_loss,
        trailing_step_pct=req.trailing_step_pct or 0.5
    )
    return {
        "symbol_direction": req.direction,
        "previous_stop_loss": req.current_stop_loss,
        "updated_trailing_stop_loss": updated_stop,
        "trail_advanced": updated_stop != req.current_stop_loss
    }
