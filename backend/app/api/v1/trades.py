from fastapi import APIRouter, HTTPException, Query
from typing import List
from app.schemas.trade import PaperOrderRequest, PaperPosition, PaperTradingSummary
from app.services.broker.paper_engine import paper_trading_engine
from app.services.broker.instruments import get_symbol_meta
from app.services.broker.angel_one import angel_broker

router = APIRouter()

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
    Retrieves all currently active open simulated paper positions with live updated LTP.
    """
    _refresh_paper_market_prices()
    return paper_trading_engine.get_open_positions()

@router.post("/close/{position_id}", response_model=PaperPosition)
async def close_paper_position(
    position_id: str,
    exit_price: float = Query(..., description="Exit price for closing the position")
):
    """
    Manually closes an open paper trading position.
    """
    try:
        closed = paper_trading_engine.close_position(position_id, exit_price, reason="MANUAL_CLOSE")
        return closed
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/exit-all", response_model=List[PaperPosition])
async def exit_all_positions(reason: str = Query("MANUAL_EXIT_ALL", description="Reason for closing all positions")):
    """
    Emergency or manual panic exit: closes all currently open positions at their last traded price.
    """
    _refresh_paper_market_prices()
    open_positions = paper_trading_engine.get_open_positions()
    closed_list = []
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
    Returns full paper trading ledger summary, available capital, unrealized P&L,
    and historical win-rate.
    """
    _refresh_paper_market_prices()
    return paper_trading_engine.get_summary()

@router.get("/history", response_model=List[PaperPosition])
async def get_paper_trade_history():
    """
    Retrieves the complete closed paper trading trade book.
    """
    return paper_trading_engine.trade_history
