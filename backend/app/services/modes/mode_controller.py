import logging
from typing import Dict, Any, List, Optional
from datetime import datetime
from app.schemas.modes import TradingModeUpdateRequest, TradingModeStatus, TradeApprovalRequest
from app.services.risk.engine import risk_engine
from app.services.broker.angel_live import angel_live_broker
from app.schemas.broker import LiveOrderRequest

logger = logging.getLogger(__name__)

class TradingModeController:
    """
    Manages the 3 distinct execution modes:
    - Mode 1: MANUAL (AI provides analysis/signals, user places orders manually)
    - Mode 2: APPROVAL (AI identifies trade, user confirms/rejects via 1-click modal)
    - Mode 3: AUTOMATIC (System executes approved strategy signals automatically)

    CRITICAL RULES:
    1. Automatic mode is disabled by default.
    2. Explicit user activation & SEBI/regulatory disclaimer consent required.
    3. Small risk caps enforced on automatic mode (default ₹1,00,000 max allocation).
    4. Emergency kill switch overrides all modes.
    """

    def __init__(self):
        self.active_mode: str = "MANUAL"
        self.is_automatic_enabled: bool = False
        self.disclaimer_acknowledged: bool = False
        self.max_capital_allocation: float = 100000.0 # Small conservative initial capital cap
        self.daily_max_loss_limit: float = 10000.0
        self.pending_approvals: Dict[str, Dict[str, Any]] = {}

    def get_status(self) -> TradingModeStatus:
        compliance_notes = [
            "SEBI Non-Promissory Compliance: No guaranteed returns or 90% accuracy promised.",
            "Capital Safeguard: Mode 3 (Automatic) is restricted to user-configured capital ceilings.",
            "Emergency Kill Switch: Always active and overrides all execution modes instantly."
        ]
        return TradingModeStatus(
            active_mode=self.active_mode,
            is_automatic_enabled=self.is_automatic_enabled,
            disclaimer_acknowledged=self.disclaimer_acknowledged,
            daily_max_loss_limit=self.daily_max_loss_limit,
            max_capital_allocation=self.max_capital_allocation,
            safety_checks_passed=not risk_engine.emergency_stop,
            emergency_stop_ready=True,
            compliance_notes=compliance_notes,
            last_updated=datetime.utcnow()
        )

    def set_mode(self, req: TradingModeUpdateRequest) -> TradingModeStatus:
        target_mode = req.mode.upper()

        if target_mode not in ["MANUAL", "APPROVAL", "AUTOMATIC"]:
            raise ValueError(f"Invalid mode '{target_mode}'. Allowed: MANUAL, APPROVAL, AUTOMATIC.")

        # Strict validation for Mode 3 (AUTOMATIC)
        if target_mode == "AUTOMATIC":
            if not req.disclaimer_acknowledged:
                raise ValueError(
                    "Automatic mode activation rejected: You must read and explicitly acknowledge the regulatory and capital risk disclaimer."
                )
            self.active_mode = "AUTOMATIC"
            self.is_automatic_enabled = True
            self.disclaimer_acknowledged = True
            self.max_capital_allocation = req.max_capital_allocation or 100000.0
            self.daily_max_loss_limit = req.daily_max_loss_limit or 10000.0
            logger.warning(f"AUTOMATIC TRADING MODE ACTIVATED with ₹{self.max_capital_allocation} capital ceiling.")
        else:
            self.active_mode = target_mode
            self.is_automatic_enabled = False
            logger.info(f"Trading mode updated to: {target_mode}")

        return self.get_status()

    def process_signal_for_execution(self, signal_data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Routes an AI signal through the active mode pipeline.
        """
        symbol = signal_data.get("symbol")
        direction = signal_data.get("signal")
        entry = signal_data.get("entry_price")
        sl = signal_data.get("stop_loss")
        target = signal_data.get("target")

        if direction not in ["BUY", "SELL"]:
            return {"status": "SKIPPED", "reason": f"Signal '{direction}' is not an entry command."}

        # Calculate position sizing with small allocation rule
        sizing = risk_engine.calculate_position_size(
            symbol=symbol,
            direction=direction,
            entry_price=entry,
            stop_loss=sl,
            target=target,
            capital=self.max_capital_allocation if self.active_mode == "AUTOMATIC" else 500000.0
        )

        if not sizing.is_valid:
            return {"status": "REJECTED_BY_RISK_ENGINE", "reason": sizing.rejection_reason}

        # MODE 1: MANUAL
        if self.active_mode == "MANUAL":
            return {
                "status": "MANUAL_READY",
                "message": "Signal generated. Available on dashboard for user manual entry.",
                "sizing": sizing.dict()
            }

        # MODE 2: APPROVAL
        elif self.active_mode == "APPROVAL":
            approval_id = f"APPR_{symbol}_{int(datetime.utcnow().timestamp())}"
            self.pending_approvals[approval_id] = {
                "signal_id": approval_id,
                "symbol": symbol,
                "direction": direction,
                "quantity": sizing.quantity,
                "entry_price": entry,
                "stop_loss": sl,
                "target": target,
                "created_at": datetime.utcnow()
            }
            return {
                "status": "AWAITING_USER_APPROVAL",
                "approval_id": approval_id,
                "message": "Setup queued in user approval terminal. 1-click confirmation required.",
                "sizing": sizing.dict()
            }

        # MODE 3: AUTOMATIC
        elif self.active_mode == "AUTOMATIC":
            # Extra pre-execution safety check
            cb = risk_engine.check_circuit_breakers(self.max_capital_allocation)
            if not cb.can_open_new_trade:
                return {
                    "status": "BLOCKED_BY_CIRCUIT_BREAKER",
                    "reasons": cb.reasons
                }

            # Place live order through Angel One broker
            live_order_req = LiveOrderRequest(
                symbol=symbol,
                token="0", # Will resolve token in broker
                exchange="NSE",
                transaction_type=direction,
                price=entry,
                quantity=sizing.quantity,
                stop_loss=sl,
                target=target,
                strategy_tag="AI_AUTO_V1"
            )
            order_res = angel_live_broker.place_order(live_order_req)
            return {
                "status": "AUTOMATICALLY_EXECUTED",
                "order_id": order_res.order_id,
                "filled_quantity": order_res.filled_quantity,
                "average_price": order_res.average_price,
                "message": "Order executed automatically under Mode 3 (Automatic)."
            }

        return {"status": "UNKNOWN_MODE"}

    def handle_user_approval(self, req: TradeApprovalRequest) -> Dict[str, Any]:
        """
        Handles user 1-click confirmation for Mode 2 (Approval).
        """
        if not req.approved:
            if req.signal_id in self.pending_approvals:
                del self.pending_approvals[req.signal_id]
            return {"status": "REJECTED_BY_USER", "message": f"Trade for {req.symbol} dismissed by trader."}

        # Place live order
        live_req = LiveOrderRequest(
            symbol=req.symbol,
            token="0",
            exchange="NSE",
            transaction_type=req.direction,
            price=req.entry_price,
            quantity=req.quantity,
            stop_loss=req.stop_loss,
            target=req.target,
            strategy_tag="AI_APPROVAL_V1"
        )
        res = angel_live_broker.place_order(live_req)
        if req.signal_id in self.pending_approvals:
            del self.pending_approvals[req.signal_id]

        return {
            "status": "APPROVED_AND_EXECUTED",
            "order_id": res.order_id,
            "message": f"Trade approved and routed to Angel One for {req.symbol}."
        }

mode_controller = TradingModeController()
