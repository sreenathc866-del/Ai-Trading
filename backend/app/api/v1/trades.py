from fastapi import APIRouter, HTTPException, Query
from typing import List
from datetime import datetime
from app.schemas.trade import PaperOrderRequest, PaperPosition, PaperTradingSummary
from app.services.broker.paper_engine import paper_trading_engine
from app.services.broker.angel_live import angel_live_broker
from app.services.broker.instruments import get_symbol_meta
from app.services.broker.angel_one import angel_broker

router = APIRouter()

def _to_live_position_schema(pos: dict) -> PaperPosition:
    return PaperPosition(
        id=pos["id"],
        symbol=pos["symbol"],
        direction=pos["direction"],
        quantity=pos["quantity"],
        entry_price=pos["entry_price"],
        current_price=pos["current_price"],
        stop_loss=pos.get("stop_loss", 0.0),
        target=pos.get("target", 0.0),
        unrealized_pnl=pos.get("unrealized_pnl", 0.0),
        unrealized_pnl_pct=pos.get("unrealized_pnl_pct", 0.0),
        slippage_cost=0.0,
        brokerage_cost=0.0,
        status=pos.get("status", "OPEN"),
        segment=pos.get("segment", "FNO" if any(k in str(pos.get("symbol", "")).upper() for k in ("CE", "PE", "FUT", "NIFTY")) else "EQUITY"),
        strategy_name="ANGEL_ONE_LIVE",
        exit_price=pos.get("exit_price"),
        realized_pnl=pos.get("realized_pnl"),
        exit_reason=pos.get("exit_reason"),
        opened_at=datetime.utcnow()
    )

def _refresh_paper_market_prices():
    open_pos = paper_trading_engine.get_open_positions()
    if not open_pos:
        return
    quotes = {}
    for pos in open_pos:
        meta = get_symbol_meta(pos.symbol)
        if meta:
            try:
                q = angel_broker.get_quote(pos.symbol, meta["token"], meta["exchange"])
                if q and "ltp" in q and q["ltp"] > 0:
                    quotes[pos.symbol] = q["ltp"]
            except Exception:
                pass
    if quotes:
        paper_trading_engine.update_market_prices(quotes)

@router.post("/order", response_model=PaperPosition)
async def place_paper_order(req: PaperOrderRequest):
    """
    Executes a simulated paper trade order with realistic slippage (0.05%), 
    brokerage (₹20/order), and automatic stop-loss/target bounds.
    """
    try:
        position = paper_trading_engine.execute_order(req)
        return position
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/positions", response_model=List[PaperPosition])
async def get_paper_positions():
    """
    Retrieves all currently active open positions:
    - When Angel One is connected: syncs directly with REAL live Angel One positions & runs SL/Target monitor.
    - Otherwise: returns simulated paper positions.
    """
    if angel_live_broker.is_connected():
        live_data = angel_live_broker.monitor_and_manage_live_positions()
        return [_to_live_position_schema(p) for p in live_data["open_positions"]]

    _refresh_paper_market_prices()
    return paper_trading_engine.get_open_positions()

@router.post("/close/{position_id}", response_model=PaperPosition)
async def close_paper_position(
    position_id: str,
    exit_price: float = Query(..., description="Exit price for closing the position")
):
    """
    Closes an open position. When Angel One is connected and position is live,
    places a REAL reverse MARKET square-off order directly on Angel One.
    """
    if angel_live_broker.is_connected() and position_id.startswith("LIVE_"):
        live_data = angel_live_broker.get_live_positions_structured(force_refresh=True)
        target_pos = next((p for p in live_data["open_positions"] if p["id"] == position_id), None)
        if not target_pos:
            raise HTTPException(status_code=404, detail=f"Live position {position_id} is already closed in Angel One.")
        try:
            angel_live_broker.square_off_position(
                symbol=target_pos["symbol"],
                direction=target_pos["direction"],
                quantity=target_pos["quantity"],
                token=target_pos.get("token", ""),
                exchange=target_pos.get("exchange", "NSE"),
                product_type=target_pos.get("product_type", "INTRADAY"),
                reason="MANUAL_CLOSE"
            )
            closed_pos = dict(target_pos)
            closed_pos["status"] = "CLOSED"
            closed_pos["exit_price"] = exit_price or target_pos["current_price"]
            closed_pos["exit_reason"] = "MANUAL_CLOSE"
            closed_pos["realized_pnl"] = target_pos.get("unrealized_pnl", 0.0)
            closed_pos["unrealized_pnl"] = 0.0
            return _to_live_position_schema(closed_pos)
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e))

    try:
        closed = paper_trading_engine.close_position(position_id, exit_price, reason="MANUAL_CLOSE")
        return closed
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/exit-all", response_model=List[PaperPosition])
async def exit_all_positions(reason: str = Query("MANUAL_EXIT_ALL", description="Reason for closing all positions")):
    """
    Emergency or manual panic exit:
    - When Angel One is connected: sends REAL reverse MARKET square-off orders for ALL open Angel One positions.
    - Also clears any open paper positions.
    """
    closed_list: List[PaperPosition] = []

    if angel_live_broker.is_connected():
        live_before = angel_live_broker.get_live_positions_structured(force_refresh=True)["open_positions"]
        angel_live_broker.square_off_all_positions(reason=reason)
        for pos in live_before:
            p_copy = dict(pos)
            p_copy["status"] = "CLOSED"
            p_copy["exit_price"] = pos["current_price"]
            p_copy["exit_reason"] = reason
            p_copy["realized_pnl"] = pos.get("unrealized_pnl", 0.0)
            p_copy["unrealized_pnl"] = 0.0
            closed_list.append(_to_live_position_schema(p_copy))
        return closed_list

    _refresh_paper_market_prices()
    open_positions = paper_trading_engine.get_open_positions()
    for pos in list(open_positions):
        try:
            closed = paper_trading_engine.close_position(pos.id, exit_price=pos.current_price, reason=reason)
            closed_list.append(closed)
        except Exception:
            pass
    return closed_list

@router.get("/summary", response_model=PaperTradingSummary)
async def get_paper_trading_summary():
    """
    Returns full trading ledger summary, available capital, unrealized/realized P&L,
    and active positions. Syncs directly with REAL Angel One positions when linked.
    """
    if angel_live_broker.is_connected():
        live_data = angel_live_broker.monitor_and_manage_live_positions()
        funds = angel_live_broker.get_funds()
        net_bal = float(funds.get("net_balance") or 0.0)
        avail_cash = float(funds.get("available_cash") or net_bal)
        open_models = [_to_live_position_schema(p) for p in live_data["open_positions"]]
        closed_raw = live_data["closed_positions"]
        invested = round(sum(p.entry_price * p.quantity for p in open_models), 2)
        wins = sum(1 for c in closed_raw if (c.get("realized_pnl") or 0.0) > 0)
        losses = sum(1 for c in closed_raw if (c.get("realized_pnl") or 0.0) <= 0)
        total_closed = len(closed_raw)
        win_rate = round((wins / total_closed) * 100.0, 2) if total_closed > 0 else 0.0

        return PaperTradingSummary(
            virtual_capital=net_bal,
            available_balance=avail_cash,
            invested_capital=invested,
            today_realized_pnl=live_data["realized_pnl"],
            unrealized_pnl=live_data["unrealized_pnl"],
            open_positions=open_models,
            total_paper_trades=total_closed,
            winning_trades=wins,
            losing_trades=losses,
            win_rate=win_rate
        )

    _refresh_paper_market_prices()
    return paper_trading_engine.get_summary()

@router.get("/history", response_model=List[PaperPosition])
async def get_paper_trade_history():
    """
    Retrieves closed trade history (real Angel One closed intraday positions when linked).
    """
    if angel_live_broker.is_connected():
        live_data = angel_live_broker.get_live_positions_structured(force_refresh=False)
        return [_to_live_position_schema(p) for p in live_data["closed_positions"]]

    return paper_trading_engine.trade_history
