import logging
from fastapi import APIRouter, HTTPException
from typing import Dict, Any, List, Optional
from app.schemas.modes import TradingModeUpdateRequest, TradingModeStatus, TradeApprovalRequest, AutoTradeTriggerRequest
from app.services.modes.mode_controller import mode_controller

logger = logging.getLogger(__name__)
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
    import time
    from app.services.broker.instruments import NSE_STOCKS_REGISTRY, get_symbol_meta
    from app.services.broker.angel_one import angel_broker
    from app.services.broker.angel_live import angel_live_broker
    from app.services.technical.engine import technical_engine
    from app.services.ai.orchestrator import ai_service
    from app.services.risk.engine import risk_engine
    from app.services.broker.paper_engine import paper_trading_engine
    from app.schemas.trade import PaperOrderRequest
    from app.schemas.broker import LiveOrderRequest

    executed = []
    skipped = []
    evaluations = []

    broker_connected = angel_live_broker.is_connected()
    real_funds = angel_live_broker.get_funds() if broker_connected else None
    real_balance = float(
        (real_funds.get("available_cash") or real_funds.get("net_balance") or real_funds.get("net") or 0.0)
        if real_funds else 0.0
    )

    # Apply user-specified acceptable daily loss limit if provided
    capital = (float(real_funds.get("net_balance") or real_balance) if (broker_connected and real_funds) else paper_trading_engine.initial_capital) or 10000.0
    max_loss_amount = capital * (risk_engine.max_daily_loss_pct / 100.0)

    if req and req.max_acceptable_loss and req.max_acceptable_loss > 0:
        if req.max_loss_type == "PERCENT":
            risk_engine.max_daily_loss_pct = float(req.max_acceptable_loss)
            max_loss_amount = capital * (risk_engine.max_daily_loss_pct / 100.0)
        else: # AMOUNT in Rupees
            max_loss_amount = float(req.max_acceptable_loss)
            if capital > 0:
                risk_engine.max_daily_loss_pct = round((max_loss_amount / capital) * 100.0, 2)

    # Register active session safety caps on live broker for continuous 2-second monitoring
    if broker_connected:
        angel_live_broker.active_max_loss = max_loss_amount
        if req and req.profit_target and req.profit_target > 0:
            angel_live_broker.active_profit_target = float(req.profit_target)

    # Calculate current day PnL (REAL Angel One M2M when connected; simulated otherwise)
    if broker_connected:
        live_book = angel_live_broker.monitor_and_manage_live_positions()
        current_day_pnl = float(live_book["total_m2m"])
        active_live_positions = list(live_book["open_positions"])
    else:
        summary = paper_trading_engine.get_summary()
        current_day_pnl = summary.today_realized_pnl + summary.unrealized_pnl
        active_live_positions = []

    current_day_loss = abs(min(current_day_pnl, 0.0))

    # 1. Daily Profit Target reached check (Greed protection: locks gains and halts new risk)
    if req and req.profit_target and req.profit_target > 0 and current_day_pnl >= req.profit_target:
        return {
            "status": "DAILY_PROFIT_TARGET_REACHED",
            "message": f"🎉 Daily profit target of +₹{req.profit_target:,.2f} reached! (Real Session P&L: +₹{current_day_pnl:,.2f}). Profits locked for today. Auto-trade halted to prevent giving gains back.",
            "reasons": [f"Target achieved (+₹{current_day_pnl:,.2f} >= +₹{req.profit_target:,.2f}). Trading session finished successfully."],
            "executed_count": 0,
            "executed": [],
            "profit_target": req.profit_target
        }

    # 2. Daily Loss Limit check
    if current_day_loss >= max_loss_amount:
        if broker_connected and active_live_positions:
            angel_live_broker.square_off_all_positions(reason="DAILY_LOSS_LIMIT_REACHED")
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
            is_live_data = bool(d.attrs.get("is_live", False))
            t = technical_engine.analyze_stock(sym, d)
            e = ai_service.evaluate(t, preferred_provider="gemini")
            return (sym, m, e, is_live_data)
        except Exception as err:
            return (sym, m, err, False)

    with ThreadPoolExecutor(max_workers=2) as executor:
        scan_results = list(executor.map(_eval_stock, symbols))

    # Prioritize highest AI setup quality scores first (e.g. 90/100 before 70/100)
    def _sort_key(item):
        if not item:
            return (-1, -1)
        _, _, e, _ = item
        if isinstance(e, Exception) or not hasattr(e, "setup_quality_score"):
            return (-1, -1)
        is_actionable = 1 if getattr(e, "signal", "") in ["BUY", "SELL"] else 0
        return (is_actionable, getattr(e, "setup_quality_score", 0))

    scan_results.sort(key=_sort_key, reverse=True)

    remaining_account_capital = real_balance if real_balance > 0 else 1000.0
    if req and req.max_capital and req.max_capital > 0:
        if broker_connected:
            used_stock_margin = sum(
                (p["entry_price"] * p["quantity"]) / 5.0
                for p in active_live_positions
                if p.get("exchange", "NSE") != "NFO"
            )
        else:
            used_stock_margin = sum(
                (p.entry_price * p.quantity) / 5.0
                for p in paper_trading_engine.get_open_positions()
            )
        stock_cap_remaining = max(0.0, float(req.max_capital) - used_stock_margin)
        remaining_account_capital = min(remaining_account_capital, stock_cap_remaining)
    broker_rejection_notes: List[str] = []

    # Track real open positions & committed stop-loss risk accurately
    if broker_connected:
        open_symbols = {p["symbol"].upper() for p in active_live_positions}
        current_open_count = len(active_live_positions)
        committed_open_risk = sum(
            abs(p["entry_price"] - p["stop_loss"]) * p["quantity"]
            for p in active_live_positions
            if p.get("stop_loss", 0) > 0
        )
    else:
        paper_open = paper_trading_engine.get_open_positions()
        open_symbols = {p.symbol.upper() for p in paper_open}
        current_open_count = len(paper_open)
        committed_open_risk = sum(
            abs(p.entry_price - p.stop_loss) * p.quantity
            for p in paper_open
        )

    for item in scan_results:
        if not item:
            continue
        symbol, meta, eval_res, is_live_data = item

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

        # SAFETY RULE: Never place a REAL live order using simulated/stale candles!
        if broker_connected and not is_live_data:
            eval_entry["status"] = "WAIT"
            eval_entry["reason"] = "Skipped: Real Angel One 15m candle data unavailable (refusing to trade on simulated prices)."
            skipped.append(f"{symbol}: Live candles unavailable")
            evaluations.append(eval_entry)
            continue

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

        # 3. Duplicate position guard & Maximum Open Positions constraint (Slots 3/3)
        if symbol.upper() in open_symbols:
            eval_entry["status"] = "ALREADY_OPEN"
            eval_entry["reason"] = f"Position already open for {symbol} in Angel One."
            skipped.append(f"{symbol}: Position already open.")
            evaluations.append(eval_entry)
            continue

        if current_open_count >= risk_engine.max_open_positions:
            eval_entry["status"] = "SLOTS_FULL"
            eval_entry["reason"] = f"All {risk_engine.max_open_positions} position slots are active. Close an open trade to enter new setups."
            skipped.append(f"{symbol}: Max open positions ({risk_engine.max_open_positions}) reached.")
            evaluations.append(eval_entry)
            continue
            
        try:
            # Remaining loss budget for today (accounting for existing open stop-loss risk)
            remaining_loss_budget = max(0.0, max_loss_amount - current_day_loss - committed_open_risk)
            if remaining_loss_budget <= 0:
                eval_entry["status"] = "RISK_LIMIT_EXCEEDED"
                eval_entry["reason"] = f"Open positions already commit full ₹{max_loss_amount:,.0f} daily loss budget."
                skipped.append(f"{symbol}: Daily risk budget fully committed.")
                evaluations.append(eval_entry)
                continue
            available_slots = max(1, risk_engine.max_open_positions - current_open_count)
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
            reward_per_unit = abs(eval_res.target - eval_res.entry_price)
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

            # Affordability check based on actual available Demat cash margin with Intraday 5x leverage (leaving 10% buffer)
            account_capital = remaining_account_capital * 0.90
            slot_margin = account_capital / available_slots
            max_exposure = slot_margin * 5.0  # 5x Intraday MIS leverage
            max_affordable_qty = int(max_exposure / eval_res.entry_price)

            if max_affordable_qty <= 0:
                if (account_capital * 5.0) >= eval_res.entry_price:
                    max_affordable_qty = 1
                else:
                    eval_entry["status"] = "BUYING_POWER_EXCEEDED"
                    eval_entry["reason"] = f"Stock price ₹{eval_res.entry_price:,.0f} exceeds available 5x buying power (₹{account_capital * 5.0:,.0f})."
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

            # Charge-aware net profit check (skip trades where charges eat the profit)
            from app.services.broker.charges import check_equity_net_viability
            viability = check_equity_net_viability(
                direction=eval_res.signal,
                entry_price=eval_res.entry_price,
                stop_loss=eval_res.stop_loss,
                target=eval_res.target,
                quantity=sizing.quantity,
                min_net_profit=100.0,
                min_net_rr=1.2,
            )
            if not viability["viable"]:
                eval_entry["status"] = "CHARGES_FILTERED"
                eval_entry["reason"] = str(viability["reason"])
                skipped.append(f"{symbol}: {viability['reason']}")
                evaluations.append(eval_entry)
                continue

            if sizing.is_valid and sizing.quantity > 0:
                if broker_connected:
                    try:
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
                            strategy_tag="AIAUTO"
                        ))
                        live_order_id = live_res.order_id

                        # Verify real Angel One order execution status (catches RMS margin rejections immediately)
                        time.sleep(0.8)
                        ord_check = angel_live_broker.get_order_status(live_order_id)
                        if ord_check.get("is_rejected"):
                            rej_txt = ord_check.get("text") or "Rejected by Angel One RMS"
                            logger.warning(f"Angel One RMS rejected {symbol} (#{live_order_id}): {rej_txt}")
                            broker_rejection_notes.append(f"{symbol}: {rej_txt}")
                            eval_entry["status"] = "BROKER_REJECTED"
                            eval_entry["reason"] = rej_txt
                            skipped.append(f"{symbol}: {rej_txt}")
                            evaluations.append(eval_entry)
                            continue

                        # Anchor SL & Target to real NSE fill price and register for 2-second auto-exit monitor
                        actual_fill = float(ord_check.get("average_price") or 0.0) or eval_res.entry_price
                        if eval_res.signal == "BUY":
                            actual_sl = round(actual_fill - risk_per_unit, 2)
                            actual_tgt = round(actual_fill + max(reward_per_unit, risk_per_unit * 2.0), 2)
                        else:
                            actual_sl = round(actual_fill + risk_per_unit, 2)
                            actual_tgt = round(actual_fill - max(reward_per_unit, risk_per_unit * 2.0), 2)

                        angel_live_broker.register_live_target(symbol, eval_res.signal, actual_fill, actual_sl, actual_tgt)
                        angel_live_broker._last_pos_ts = 0.0  # Force position refresh

                        est_margin = (actual_fill * sizing.quantity) / 5.0
                        remaining_account_capital = max(0.0, remaining_account_capital - est_margin)
                        committed_open_risk += sizing.max_acceptable_risk
                        open_symbols.add(symbol.upper())
                        current_open_count += 1
                        risk_engine.open_trades_count = current_open_count

                        eval_entry["status"] = "EXECUTED"
                        eval_entry["entry_price"] = actual_fill
                        eval_entry["stop_loss"] = actual_sl
                        eval_entry["target"] = actual_tgt
                        eval_entry["reason"] = f"LIVE Angel One Order #{live_order_id} ({sizing.quantity} qty @ ₹{actual_fill:.2f})."
                        eval_entry["quantity"] = sizing.quantity
                        eval_entry["is_live"] = True
                        evaluations.append(eval_entry)

                        executed.append({
                            "id": live_order_id,
                            "symbol": symbol,
                            "direction": eval_res.signal,
                            "quantity": sizing.quantity,
                            "entry_price": actual_fill,
                            "stop_loss": actual_sl,
                            "target": actual_tgt,
                            "score": eval_res.setup_quality_score,
                            "is_live": True,
                            "live_note": f"Live Angel One #{live_order_id}"
                        })
                    except Exception as live_err:
                        live_error_reason = str(live_err)
                        logger.error(f"Failed to place live Angel One order for {symbol}: {live_err}")
                        broker_rejection_notes.append(f"{symbol}: {live_error_reason}")
                        eval_entry["status"] = "BROKER_REJECTED"
                        eval_entry["reason"] = live_error_reason
                        skipped.append(f"{symbol}: {live_error_reason}")
                        evaluations.append(eval_entry)
                        continue
                else:
                    order = paper_trading_engine.execute_order(PaperOrderRequest(
                        symbol=symbol,
                        direction=eval_res.signal,
                        entry_price=eval_res.entry_price,
                        stop_loss=eval_res.stop_loss,
                        target=eval_res.target,
                        quantity=sizing.quantity,
                        strategy_name="AI_AUTO_TRADE"
                    ))
                    committed_open_risk += sizing.max_acceptable_risk
                    open_symbols.add(symbol.upper())
                    current_open_count += 1

                    eval_entry["status"] = "EXECUTED"
                    eval_entry["reason"] = f"Simulated Paper Order ({sizing.quantity} qty — Demat not linked)."
                    eval_entry["quantity"] = sizing.quantity
                    eval_entry["is_live"] = False
                    evaluations.append(eval_entry)

                    executed.append({
                        "id": order.id,
                        "symbol": order.symbol,
                        "direction": order.direction,
                        "quantity": order.quantity,
                        "entry_price": order.entry_price,
                        "stop_loss": order.stop_loss,
                        "target": order.target,
                        "score": eval_res.setup_quality_score,
                        "is_live": False,
                        "live_note": "Simulated (Link Demat for live)"
                    })
            else:
                eval_entry["status"] = "REJECTED"
                eval_entry["reason"] = sizing.rejection_reason or "Position sizing rejected by risk rules."
                skipped.append(f"{symbol}: Sizing rejected - {eval_entry['reason']}")
                evaluations.append(eval_entry)
        except Exception as e:
            logger.error(f"Auto-trade evaluation error for {symbol}: {e}")
            eval_entry["status"] = "ERROR"
            eval_entry["reason"] = str(e)
            skipped.append(f"{symbol}: {str(e)}")
            evaluations.append(eval_entry)
            
    summary_msg = f"Market Open Auto-Scan executed. {len(executed)} {'live ' if broker_connected else ''}trades opened, {len(evaluations)} setups evaluated."
    if len(executed) == 0 and broker_rejection_notes:
        summary_msg = f"0 live trades opened — Broker notice: {broker_rejection_notes[0]}"

    return {
        "status": "COMPLETED",
        "message": summary_msg,
        "executed_count": len(executed),
        "executed": executed,
        "skipped_sample": skipped[:4],
        "evaluations": evaluations,
        "broker_connected": broker_connected
    }
