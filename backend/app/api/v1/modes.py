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
    evaluations = []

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

    # Calculate current day PnL (realized + unrealized)
    summary = paper_trading_engine.get_summary()
    current_day_pnl = summary.today_realized_pnl + summary.unrealized_pnl
    current_day_loss = abs(min(current_day_pnl, 0.0))

    # 1. Daily Profit Target reached check (Greed protection: locks gains and halts new risk)
    if req and req.profit_target and req.profit_target > 0 and current_day_pnl >= req.profit_target:
        return {
            "status": "DAILY_PROFIT_TARGET_REACHED",
            "message": f"🎉 Daily profit target of +₹{req.profit_target:,.2f} reached! (Session P&L: +₹{current_day_pnl:,.2f}). Profits locked for today. Auto-trade halted to prevent giving gains back.",
            "reasons": [f"Target achieved (+₹{current_day_pnl:,.2f} >= +₹{req.profit_target:,.2f}). Trading session finished successfully."],
            "executed_count": 0,
            "executed": [],
            "profit_target": req.profit_target
        }

    # 2. Daily Loss Limit check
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

    from concurrent.futures import ThreadPoolExecutor

    symbols = [s for s, m in NSE_STOCKS_REGISTRY.items() if not m.get("is_index")]

    def _eval_stock(sym: str):
        m = get_symbol_meta(sym)
        if not m:
            return None
        try:
            d = angel_broker.get_historical_data(sym, m["token"], m["exchange"], "FIFTEEN_MINUTE")
            t = technical_engine.analyze_stock(sym, d)
            e = ai_service.evaluate(t, preferred_provider="gemini")
            return (sym, m, e)
        except Exception as err:
            return (sym, m, err)

    with ThreadPoolExecutor(max_workers=6) as executor:
        scan_results = list(executor.map(_eval_stock, symbols))

    for item in scan_results:
        if not item:
            continue
        symbol, meta, eval_res = item

        if isinstance(eval_res, Exception) or not hasattr(eval_res, "signal"):
            err_msg = str(eval_res)
            skipped.append(f"{symbol}: {err_msg}")
            evaluations.append({
                "symbol": symbol,
                "signal": "ERROR",
                "score": 0,
                "entry_price": 0.0,
                "stop_loss": 0.0,
                "target": 0.0,
                "status": "ERROR",
                "reason": f"Scan error: {err_msg}"
            })
            continue

        eval_entry = {
            "symbol": symbol,
            "signal": eval_res.signal,
            "score": eval_res.setup_quality_score,
            "entry_price": eval_res.entry_price,
            "stop_loss": eval_res.stop_loss,
            "target": eval_res.target,
            "status": "SKIPPED",
            "reason": ""
        }

        # 1. Non-trade signal check
        if eval_res.signal not in ["BUY", "SELL"]:
            eval_entry["status"] = "WAIT"
            eval_entry["reason"] = f"Signal is {eval_res.signal} (Setup consolidation / uncertain)"
            skipped.append(f"{symbol}: {eval_res.signal}")
            evaluations.append(eval_entry)
            continue

        # 2. Setup quality score threshold (70/100)
        if eval_res.setup_quality_score < 70:
            eval_entry["status"] = "WATCHLIST"
            eval_entry["reason"] = f"Score {eval_res.setup_quality_score}/100 is below minimum 70 entry threshold"
            skipped.append(f"{symbol}: Score {eval_res.setup_quality_score} < 70")
            evaluations.append(eval_entry)
            continue

        # 3. Maximum Open Positions constraint (Slots 3/3)
        current_open_positions = len(paper_trading_engine.get_open_positions())
        if current_open_positions >= risk_engine.max_open_positions:
            eval_entry["status"] = "SLOTS_FULL"
            eval_entry["reason"] = f"All {risk_engine.max_open_positions} position slots are active. Close an open trade to enter new setups."
            skipped.append(f"{symbol}: Max open positions ({risk_engine.max_open_positions}) reached.")
            evaluations.append(eval_entry)
            continue
            
        try:
            # Remaining loss budget for today
            remaining_loss_budget = max(0.0, max_loss_amount - current_day_loss)
            available_slots = max(1, risk_engine.max_open_positions - current_open_positions)
            per_trade_risk_budget = min(remaining_loss_budget / available_slots, remaining_loss_budget)

            # Derive sizing capital from user's loss budget so risk per trade matches per_trade_risk_budget
            effective_capital = (per_trade_risk_budget / (risk_engine.risk_per_trade_pct / 100.0)) if per_trade_risk_budget > 0 else 500000.0

            sizing = risk_engine.calculate_position_size(
                symbol=symbol,
                direction=eval_res.signal,
                entry_price=eval_res.entry_price,
                stop_loss=eval_res.stop_loss,
                target=eval_res.target,
                capital=effective_capital
            )
            
            risk_per_unit = abs(eval_res.entry_price - eval_res.stop_loss)
            if risk_per_unit <= 0:
                eval_entry["status"] = "REJECTED"
                eval_entry["reason"] = "Stop loss equals or conflicts with entry price."
                skipped.append(f"{symbol}: Invalid stop-loss")
                evaluations.append(eval_entry)
                continue

            # If quantity computed as 0 because capital calculation was small, permit 1 share if risk per unit fits budget
            if (not sizing.is_valid or sizing.quantity <= 0) and risk_per_unit <= remaining_loss_budget:
                sizing.quantity = 1
                sizing.is_valid = True
                sizing.max_acceptable_risk = round(risk_per_unit, 2)

            # Affordability check based on account balance (e.g. ₹1,000) with Intraday 5x leverage
            from app.services.broker.angel_live import angel_live_broker
            real_funds = angel_live_broker.get_funds() if angel_live_broker.is_connected() else None
            real_balance = real_funds.get("net", 0.0) if real_funds else 0.0
            account_capital = real_balance if real_balance > 0 else 1000.0

            slot_margin = account_capital / available_slots
            max_exposure = slot_margin * 5.0 # 5x Intraday MIS leverage
            max_affordable_qty = int(max_exposure / eval_res.entry_price)

            if max_affordable_qty <= 0:
                if (account_capital * 5.0) >= eval_res.entry_price:
                    max_affordable_qty = 1
                else:
                    eval_entry["status"] = "BUYING_POWER_EXCEEDED"
                    eval_entry["reason"] = f"Stock price ₹{eval_res.entry_price:,.0f} exceeds total 5x buying power (₹{account_capital * 5.0:,.0f})."
                    skipped.append(f"{symbol}: Price ₹{eval_res.entry_price:.0f} exceeds buying power.")
                    evaluations.append(eval_entry)
                    continue

            sizing.quantity = min(sizing.quantity, max_affordable_qty)
            if sizing.quantity <= 0 and (account_capital * 5.0) >= eval_res.entry_price and risk_per_unit <= remaining_loss_budget:
                sizing.quantity = 1
                sizing.is_valid = True

            sizing.max_acceptable_risk = round(sizing.quantity * risk_per_unit, 2)
            sizing.total_exposure = round(sizing.quantity * eval_res.entry_price, 2)

            # Check that this trade's max risk does not breach remaining daily loss budget
            if sizing.max_acceptable_risk > remaining_loss_budget:
                eval_entry["status"] = "RISK_LIMIT_EXCEEDED"
                eval_entry["reason"] = f"Trade risk ₹{sizing.max_acceptable_risk:.0f} exceeds remaining loss buffer ₹{remaining_loss_budget:.0f}."
                skipped.append(f"{symbol}: Trade risk ₹{sizing.max_acceptable_risk:.0f} exceeds remaining day loss budget ₹{remaining_loss_budget:.0f}.")
                evaluations.append(eval_entry)
                continue

            if sizing.is_valid and sizing.quantity > 0:
                live_order_id = None
                live_error_reason = None
                try:
                    from app.services.broker.angel_live import angel_live_broker
                    from app.schemas.broker import LiveOrderRequest
                    if angel_live_broker.is_connected():
                        trading_sym = f"{symbol}-EQ" if not symbol.endswith("-EQ") else symbol
                        live_res = angel_live_broker.place_order(LiveOrderRequest(
                            symbol=trading_sym,
                            token=str(meta.get("token", "")),
                            exchange=meta.get("exchange", "NSE"),
                            transaction_type=eval_res.signal,
                            order_type="MARKET",
                            product_type="INTRADAY",
                            price=eval_res.entry_price,
                            quantity=sizing.quantity,
                            stop_loss=eval_res.stop_loss,
                            target=eval_res.target,
                            strategy_tag="AI_AUTO_TRADE"
                        ))
                        live_order_id = live_res.order_id
                except Exception as live_err:
                    live_error_reason = str(live_err)
                    logger.error(f"Failed to place live Angel One order for {symbol}: {live_err}")

                order = paper_trading_engine.execute_order(PaperOrderRequest(
                    symbol=symbol,
                    direction=eval_res.signal,
                    entry_price=eval_res.entry_price,
                    stop_loss=eval_res.stop_loss,
                    target=eval_res.target,
                    quantity=sizing.quantity,
                    strategy_name="AI_AUTO_TRADE"
                ))
                
                eval_entry["status"] = "EXECUTED"
                eval_entry["reason"] = f"Executed {sizing.quantity} shares ({'Live Angel One' if live_order_id else 'Simulated'})."
                eval_entry["quantity"] = sizing.quantity
                eval_entry["is_live"] = bool(live_order_id)
                evaluations.append(eval_entry)

                executed.append({
                    "id": live_order_id or order.id,
                    "symbol": order.symbol,
                    "direction": order.direction,
                    "quantity": order.quantity,
                    "entry_price": order.entry_price,
                    "stop_loss": order.stop_loss,
                    "target": order.target,
                    "score": eval_res.setup_quality_score,
                    "is_live": bool(live_order_id),
                    "live_note": f"Live order {live_order_id}" if live_order_id else (f"Simulated ({live_error_reason})" if live_error_reason else "Simulated")
                })
            else:
                eval_entry["status"] = "REJECTED"
                eval_entry["reason"] = sizing.rejection_reason or "Position sizing rejected by risk rules."
                skipped.append(f"{symbol}: Sizing rejected - {eval_entry['reason']}")
                evaluations.append(eval_entry)
        except Exception as e:
            eval_entry["status"] = "ERROR"
            eval_entry["reason"] = str(e)
            skipped.append(f"{symbol}: {str(e)}")
            evaluations.append(eval_entry)
            
    return {
        "status": "COMPLETED",
        "message": f"Market Open Auto-Scan executed. {len(executed)} trades opened, {len(skipped)} setups evaluated.",
        "executed_count": len(executed),
        "executed": executed,
        "skipped_sample": skipped[:4],
        "evaluations": evaluations
    }
