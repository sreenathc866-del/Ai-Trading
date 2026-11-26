import uuid
import logging
from typing import Dict, List, Optional
from datetime import datetime
from app.schemas.trade import PaperOrderRequest, PaperPosition, PaperTradingSummary
from app.services.risk.engine import risk_engine
from app.db.firestore import record_paper_trade

logger = logging.getLogger(__name__)

class PaperTradingEngine:
    """
    Simulated Paper Trading Engine.
    Simulates real-world market execution mechanics:
    - Brokerage: Standard ₹20 per executed order (₹40 round trip)
    - Slippage: 0.05% price penalty on market fills
    - Regulatory Charges / Taxes: 0.02% (STT, Exchange turnover, GST, Stamp duty)
    - Dynamic stop-loss and target monitoring
    - Capital balance tracking
    """

    def __init__(self, initial_capital: float = 500000.0):
        self.initial_capital: float = initial_capital
        self.available_balance: float = initial_capital
        self.positions: Dict[str, PaperPosition] = {}
        self.trade_history: List[PaperPosition] = []

    def execute_order(self, req: PaperOrderRequest) -> PaperPosition:
        """
        Simulates order entry with slippage and transaction costs.
        """
        # Circuit Breaker Verification
        cb_status = risk_engine.check_circuit_breakers(self.initial_capital)
        if not cb_status.can_open_new_trade:
            reasons_str = "; ".join(cb_status.reasons)
            raise ValueError(f"Trade Execution Blocked by Risk Guard: {reasons_str}")

        if len(self.get_open_positions()) >= risk_engine.max_open_positions:
            raise ValueError(f"Max open positions limit ({risk_engine.max_open_positions}) reached.")

        # Simulate Realistic Market Execution Slippage (0.05%)
        slippage_pct = 0.0005
        if req.direction.upper() == "BUY":
            filled_entry = round(req.entry_price * (1.0 + slippage_pct), 2)
        else:
            filled_entry = round(req.entry_price * (1.0 - slippage_pct), 2)

        slippage_cost = round(abs(filled_entry - req.entry_price) * req.quantity, 2)
        brokerage = 20.0 # Flat ₹20 per trade (Angel One / Discount broker rate)
        stt_and_taxes = round(filled_entry * req.quantity * 0.0002, 2) # ~0.02% regulatory friction
        total_entry_cost = brokerage + stt_and_taxes

        # Deduct margin/exposure from balance
        required_capital = round(filled_entry * req.quantity, 2)
        if required_capital > self.available_balance:
            raise ValueError(f"Insufficient funds: Required ₹{required_capital}, available ₹{self.available_balance}")

        self.available_balance -= required_capital

        position_id = f"PTRD_{uuid.uuid4().hex[:8].upper()}"
        pos = PaperPosition(
            id=position_id,
            symbol=req.symbol.upper(),
            direction=req.direction.upper(),
            quantity=req.quantity,
            entry_price=filled_entry,
            current_price=filled_entry,
            stop_loss=req.stop_loss,
            target=req.target,
            unrealized_pnl=-total_entry_cost, # Starts with fee friction
            unrealized_pnl_pct=round((-total_entry_cost / required_capital) * 100, 2),
            slippage_cost=slippage_cost,
            brokerage_cost=total_entry_cost,
            status="OPEN",
            opened_at=datetime.utcnow()
        )

        self.positions[position_id] = pos
        risk_engine.open_trades_count = len(self.get_open_positions())
        logger.info(f"Simulated {req.direction} order opened for {req.symbol}: Qty={req.quantity} @ ₹{filled_entry}")
        
        try:
            record_paper_trade(pos.model_dump(mode="json"))
        except Exception as e:
            logger.debug(f"Could not persist paper trade to Firestore: {e}")

        return pos

    def update_market_prices(self, current_quotes: Dict[str, float]) -> List[PaperPosition]:
        """
        Updates live P&L for open positions and checks automated stop-loss / target triggers.
        """
        closed_positions = []
        for pos_id, pos in list(self.positions.items()):
            if pos.status != "OPEN":
                continue

            current_ltp = current_quotes.get(pos.symbol)
            if not current_ltp:
                continue

            pos.current_price = current_ltp

            # Calculate Unrealized PnL
            if pos.direction == "BUY":
                gross_pnl = (current_ltp - pos.entry_price) * pos.quantity
                # Trigger Checks
                if current_ltp <= pos.stop_loss:
                    self.close_position(pos_id, exit_price=pos.stop_loss, reason="STOP_LOSS_HIT")
                    closed_positions.append(pos)
                    continue
                elif current_ltp >= pos.target:
                    self.close_position(pos_id, exit_price=pos.target, reason="TARGET_HIT")
                    closed_positions.append(pos)
                    continue
            else: # SELL
                gross_pnl = (pos.entry_price - current_ltp) * pos.quantity
                if current_ltp >= pos.stop_loss:
                    self.close_position(pos_id, exit_price=pos.stop_loss, reason="STOP_LOSS_HIT")
                    closed_positions.append(pos)
                    continue
                elif current_ltp <= pos.target:
                    self.close_position(pos_id, exit_price=pos.target, reason="TARGET_HIT")
                    closed_positions.append(pos)
                    continue

            net_pnl = gross_pnl - pos.brokerage_cost
            pos.unrealized_pnl = round(net_pnl, 2)
            pos.unrealized_pnl_pct = round((net_pnl / (pos.entry_price * pos.quantity)) * 100, 2)

        return closed_positions

    def close_position(self, position_id: str, exit_price: float, reason: str = "MANUAL_CLOSE") -> PaperPosition:
        """
        Closes an open paper trade, calculates final net realized P&L, and returns margin to available balance.
        """
        pos = self.positions.get(position_id)
        if not pos or pos.status != "OPEN":
            raise ValueError(f"Position {position_id} not found or already closed.")

        # Slippage and exit fees
        exit_brokerage = 20.0
        exit_taxes = round(exit_price * pos.quantity * 0.0002, 2)
        total_brokerage = pos.brokerage_cost + exit_brokerage + exit_taxes

        if pos.direction == "BUY":
            gross_pnl = (exit_price - pos.entry_price) * pos.quantity
        else:
            gross_pnl = (pos.entry_price - exit_price) * pos.quantity

        net_realized = round(gross_pnl - total_brokerage, 2)

        pos.exit_price = exit_price
        pos.realized_pnl = net_realized
        pos.unrealized_pnl = 0.0
        pos.brokerage_cost = round(total_brokerage, 2)
        pos.status = "CLOSED"
        pos.exit_reason = reason
        pos.closed_at = datetime.utcnow()

        # Return capital + PnL
        returned_capital = (pos.entry_price * pos.quantity) + net_realized
        self.available_balance = round(self.available_balance + returned_capital, 2)

        # Update Risk Engine state
        risk_engine.realized_pnl_today += net_realized
        risk_engine.open_trades_count = len(self.get_open_positions())
        if net_realized < 0:
            risk_engine.consecutive_losses += 1
        else:
            risk_engine.consecutive_losses = 0

        self.trade_history.append(pos)
        logger.info(f"Position {position_id} ({pos.symbol}) closed: Exit=₹{exit_price}, Net P&L=₹{net_realized} [{reason}]")
        
        try:
            record_paper_trade(pos.model_dump(mode="json"))
        except Exception as e:
            logger.debug(f"Could not update closed paper trade in Firestore: {e}")

        return pos

    def get_open_positions(self) -> List[PaperPosition]:
        return [p for p in self.positions.values() if p.status == "OPEN"]

    def get_summary(self) -> PaperTradingSummary:
        open_pos = self.get_open_positions()
        invested = sum(p.entry_price * p.quantity for p in open_pos)
        unrealized = sum(p.unrealized_pnl for p in open_pos)

        closed = [p for p in self.positions.values() if p.status == "CLOSED"]
        winning = sum(1 for p in closed if (p.realized_pnl or 0) > 0)
        losing = sum(1 for p in closed if (p.realized_pnl or 0) <= 0)
        win_rate = round((winning / len(closed) * 100.0), 2) if closed else 0.0

        return PaperTradingSummary(
            virtual_capital=self.initial_capital,
            available_balance=round(self.available_balance, 2),
            invested_capital=round(invested, 2),
            today_realized_pnl=round(risk_engine.realized_pnl_today, 2),
            unrealized_pnl=round(unrealized, 2),
            open_positions=open_pos,
            total_paper_trades=len(closed),
            winning_trades=winning,
            losing_trades=losing,
            win_rate=win_rate
        )

paper_trading_engine = PaperTradingEngine()
