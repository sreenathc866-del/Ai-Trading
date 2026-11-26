from fastapi import APIRouter, HTTPException
from typing import Dict, Any, List, Optional
from app.schemas.modes import TradingModeUpdateRequest, TradingModeStatus, TradeApprovalRequest, AutoTradeTriggerRequest
from app.services.modes.mode_controller import mode_controller

router = APIRouter()

@router.get("/status", response_model=TradingModeStatus)
async def get_trading_mode_status():
    """
    Returns current operating mode (MANUAL, APPROVAL, or AUTOMATIC) and safety parameters.
    """
    return mode_controller.get_status()

@router.post("/set-mode", response_model=TradingModeStatus)
async def update_trading_mode(req: TradingModeUpdateRequest):
    """
    Sets trading mode. Mode 3 (AUTOMATIC) strictly requires disclaimer_acknowledged=True.
    """
    try:
        updated = mode_controller.set_mode(req)
        return updated
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/pending-approvals")
async def get_pending_approvals():
    """
    Returns list of trades waiting for 1-click user confirmation in Mode 2 (APPROVAL).
    """
    return list(mode_controller.pending_approvals.values())

@router.post("/respond-approval")
async def respond_to_trade_approval(req: TradeApprovalRequest):
    """
    Submits user approval or rejection for a Mode 2 trade.
    """
    try:
        res = mode_controller.handle_user_approval(req)
        return res
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/trigger-auto-trade")
async def trigger_market_open_auto_trade(req: Optional[AutoTradeTriggerRequest] = None):
    """
    Market Open Auto-Trade Trigger:
    Scans tracked NSE stocks at market open, evaluates AI confluence, 
    and automatically enters qualified trades adhering strictly to risk limits
    and user-specified maximum acceptable loss for the day.
    """
    from app.services.broker.instruments import NSE_STOCKS_REGISTRY, get_symbol_meta
    from app.services.broker.angel_one import angel_broker
    from app.services.technical.engine import technical_engine
    from app.services.ai.orchestrator import ai_service
    from app.services.risk.engine import risk_engine
    from app.services.broker.paper_engine import paper_trading_engine
    from app.schemas.trade import PaperOrderRequest

    executed = []
    skipped = []

    # Apply user-specified acceptable daily loss limit if provided
    capital = paper_trading_engine.initial_capital
    max_loss_amount = capital * (risk_engine.max_daily_loss_pct / 100.0)

    if req and req.max_acceptable_loss and req.max_acceptable_loss > 0:
        if req.max_loss_type == "PERCENT":
            risk_engine.max_daily_loss_pct = float(req.max_acceptable_loss)
            max_loss_amount = capital * (risk_engine.max_daily_loss_pct / 100.0)
        else: # AMOUNT in Rupees
            max_loss_amount = float(req.max_acceptable_loss)
            if capital > 0:
                risk_engine.max_daily_loss_pct = round((max_loss_amount / capital) * 100.0, 2)

    # Calculate current day loss (realized + unrealized)
    summary = paper_trading_engine.get_summary()
    current_day_pnl = summary.today_realized_pnl + summary.unrealized_pnl
    current_day_loss = abs(min(current_day_pnl, 0.0))

    if current_day_loss >= max_loss_amount:
        return {
            "status": "DAILY_LOSS_LIMIT_REACHED",
            "message": f"Daily loss limit of ₹{max_loss_amount:,.2f} reached (Current Loss: -₹{current_day_loss:,.2f}). Auto-trade halted for the session to protect capital.",
            "reasons": [f"Current daily loss (-₹{current_day_loss:,.2f}) has reached acceptable loss limit (-₹{max_loss_amount:,.2f})."],
            "executed_count": 0,
            "executed": [],
            "max_loss_limit": max_loss_amount
        }

    cb = risk_engine.check_circuit_breakers(capital)
    if not cb.can_open_new_trade:
        return {
            "status": "BLOCKED_BY_RISK_GUARD",
            "message": "Circuit breaker active. Auto-trade cancelled.",
            "reasons": cb.reasons,
            "executed_count": 0,
            "executed": []
        }

    symbols = [s for s, m in NSE_STOCKS_REGISTRY.items() if not m.get("is_index")]
    
    for symbol in symbols:
        if len(paper_trading_engine.get_open_positions()) >= risk_engine.max_open_positions:
            skipped.append(f"{symbol}: Max open positions ({risk_engine.max_open_positions}) reached.")
            break
            
        meta = get_symbol_meta(symbol)
        if not meta:
            continue
            
        try:
            df = angel_broker.get_historical_data(symbol, meta["token"], meta["exchange"], "FIFTEEN_MINUTE")
            tech = technical_engine.analyze_stock(symbol, df)
            eval_res = ai_service.evaluate(tech, preferred_provider="gemini")
            
            if eval_res.signal in ["BUY", "SELL"] and eval_res.setup_quality_score >= 70:
                sizing = risk_engine.calculate_position_size(
                    symbol=symbol,
                    direction=eval_res.signal,
                    entry_price=eval_res.entry_price,
                    stop_loss=eval_res.stop_loss,
                    target=eval_res.target,
                    capital=paper_trading_engine.initial_capital
                )
                
                # Check that this trade's max risk does not breach remaining daily loss budget
                remaining_loss_budget = max_loss_amount - current_day_loss
                if sizing.max_acceptable_risk > remaining_loss_budget:
                    skipped.append(f"{symbol}: Trade risk ₹{sizing.max_acceptable_risk:.0f} exceeds remaining day loss budget ₹{remaining_loss_budget:.0f}.")
                    continue

                if sizing.is_valid and sizing.quantity > 0:
                    order = paper_trading_engine.execute_order(PaperOrderRequest(
                        symbol=symbol,
                        direction=eval_res.signal,
                        entry_price=eval_res.entry_price,
                        stop_loss=eval_res.stop_loss,
                        target=eval_res.target,
                        quantity=sizing.quantity
                    ))
                    executed.append({
                        "id": order.id,
                        "symbol": order.symbol,
                        "direction": order.direction,
                        "quantity": order.quantity,
                        "entry_price": order.entry_price,
                        "stop_loss": order.stop_loss,
                        "target": order.target,
                        "score": eval_res.setup_quality_score
                    })
                else:
                    skipped.append(f"{symbol}: Sizing rejected")
            else:
                skipped.append(f"{symbol}: {eval_res.signal}")
        except Exception as e:
            skipped.append(f"{symbol}: {str(e)}")
            
    return {
        "status": "COMPLETED",
        "message": f"Market Open Auto-Scan executed. {len(executed)} trades opened, {len(skipped)} setups evaluated.",
        "executed_count": len(executed),
        "executed": executed,
        "skipped_sample": skipped[:4]
    }
