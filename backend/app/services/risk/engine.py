import logging
from typing import Dict, Any, List, Optional
from app.schemas.risk import PositionSizingResponse, CircuitBreakerStatus
from app.services.broker.instruments import get_symbol_meta

logger = logging.getLogger(__name__)

class RiskManagementEngine:
    """
    Core Risk Management Module.
    Enforces non-negotiable capital protection rules:
    1. Max Risk Per Trade: Fixed 0.5% of total capital.
    2. Position Sizing: Quantity = (Capital * Risk%) / |Entry - StopLoss|
    3. Maximum Daily Loss Limit: 2.0% of portfolio capital.
    4. Maximum Open Positions: 3 simultaneous positions.
    5. Minimum Risk/Reward Ratio: 1:2.0.
    6. Emergency Stop Circuit Breaker.
    """

    def __init__(self):
        # Default portfolio risk baseline
        self.default_capital: float = 500000.0
        self.risk_per_trade_pct: float = 0.5   # 0.5% max risk per trade
        self.max_daily_loss_pct: float = 2.0   # 2.0% max loss per day
        self.min_risk_reward_ratio: float = 2.0
        self.max_open_positions: int = 2
        self.emergency_stop: bool = False

        # Session tracking state
        self.realized_pnl_today: float = 0.0
        self.open_trades_count: int = 0
        self.consecutive_losses: int = 0

    def calculate_position_size(
        self,
        symbol: str,
        direction: str,
        entry_price: float,
        stop_loss: float,
        target: float,
        capital: Optional[float] = None
    ) -> PositionSizingResponse:
        current_capital = capital if capital and capital > 0 else self.default_capital
        direction_upper = direction.upper()

        # Step 1: Calculate Risk Per Unit
        if direction_upper == "BUY":
            risk_per_unit = entry_price - stop_loss
            reward_per_unit = target - entry_price
        else: # SELL / SHORT
            risk_per_unit = stop_loss - entry_price
            reward_per_unit = entry_price - target

        # Step 2: Validate Risk/Reward
        if risk_per_unit <= 0:
            return PositionSizingResponse(
                symbol=symbol,
                direction=direction_upper,
                entry_price=entry_price,
                stop_loss=stop_loss,
                target=target,
                risk_per_unit=0.0,
                max_acceptable_risk=0.0,
                quantity=0,
                total_exposure=0.0,
                risk_reward_ratio=0.0,
                risk_percent=self.risk_per_trade_pct,
                is_valid=False,
                rejection_reason=f"Invalid stop-loss: risk per unit ({risk_per_unit}) must be positive."
            )

        rrr = round(reward_per_unit / risk_per_unit, 2)
        if rrr < self.min_risk_reward_ratio:
            return PositionSizingResponse(
                symbol=symbol,
                direction=direction_upper,
                entry_price=entry_price,
                stop_loss=stop_loss,
                target=target,
                risk_per_unit=round(risk_per_unit, 2),
                max_acceptable_risk=0.0,
                quantity=0,
                total_exposure=0.0,
                risk_reward_ratio=rrr,
                risk_percent=self.risk_per_trade_pct,
                is_valid=False,
                rejection_reason=f"Risk/Reward {rrr} is below required minimum of 1:{self.min_risk_reward_ratio}."
            )

        # Step 3: Compute Quantity Based on 0.5% Capital
        max_acceptable_risk = round(current_capital * (self.risk_per_trade_pct / 100.0), 2)
        raw_quantity = int(max_acceptable_risk / risk_per_unit)

        # Step 4: Adjust for Lot Size if instrument has specific lot constraints (e.g. Indices / F&O)
        meta = get_symbol_meta(symbol)
        lot_size = meta.get("lot_size", 1) if meta else 1
        
        if lot_size > 1:
            quantity = (raw_quantity // lot_size) * lot_size
        else:
            quantity = raw_quantity

        if quantity <= 0:
            return PositionSizingResponse(
                symbol=symbol,
                direction=direction_upper,
                entry_price=entry_price,
                stop_loss=stop_loss,
                target=target,
                risk_per_unit=round(risk_per_unit, 2),
                max_acceptable_risk=max_acceptable_risk,
                quantity=0,
                total_exposure=0.0,
                risk_reward_ratio=rrr,
                risk_percent=self.risk_per_trade_pct,
                is_valid=False,
                rejection_reason="Calculated quantity is 0; stop-loss is too wide relative to 0.5% capital risk."
            )

        total_exposure = round(quantity * entry_price, 2)

        return PositionSizingResponse(
            symbol=symbol,
            direction=direction_upper,
            entry_price=entry_price,
            stop_loss=stop_loss,
            target=target,
            risk_per_unit=round(risk_per_unit, 2),
            max_acceptable_risk=max_acceptable_risk,
            quantity=quantity,
            total_exposure=total_exposure,
            risk_reward_ratio=rrr,
            risk_percent=self.risk_per_trade_pct,
            is_valid=True,
            rejection_reason=None
        )

    def check_circuit_breakers(self, current_capital: Optional[float] = None) -> CircuitBreakerStatus:
        """
        Evaluates whether new trades can be executed or if the daily loss circuit breaker /
        emergency stop has halted trading.
        """
        cap = current_capital or self.default_capital
        max_allowed_loss_amount = cap * (self.max_daily_loss_pct / 100.0)

        # Daily Drawdown percentage
        drawdown_amount = abs(min(self.realized_pnl_today, 0.0))
        drawdown_pct = round((drawdown_amount / cap) * 100.0, 2)

        reasons = []
        is_circuit_breaker_triggered = False

        # 1. Emergency stop button
        if self.emergency_stop:
            is_circuit_breaker_triggered = True
            reasons.append("Emergency Kill Switch is currently ACTIVE.")

        # 2. Daily Loss Limit Check
        if drawdown_pct >= self.max_daily_loss_pct:
            is_circuit_breaker_triggered = True
            reasons.append(
                f"Daily Drawdown ({drawdown_pct}%) reached/exceeded the maximum 2.0% daily limit (₹{max_allowed_loss_amount}). All trading halted for session."
            )

        # 3. Max Open Positions
        if self.open_trades_count >= self.max_open_positions:
            reasons.append(
                f"Maximum open positions limit ({self.max_open_positions}) reached. Close an open position to proceed."
            )

        # 4. Consecutive Loss Protection
        if self.consecutive_losses >= 3:
            reasons.append("3 consecutive losses recorded today. Cool-down rule active before new setups.")

        can_trade = not is_circuit_breaker_triggered and (self.open_trades_count < self.max_open_positions) and (self.consecutive_losses < 3)

        return CircuitBreakerStatus(
            daily_drawdown_amount=round(drawdown_amount, 2),
            daily_drawdown_pct=drawdown_pct,
            max_daily_loss_pct=self.max_daily_loss_pct,
            is_circuit_breaker_triggered=is_circuit_breaker_triggered,
            emergency_stop_active=self.emergency_stop,
            open_positions_count=self.open_trades_count,
            max_open_positions=self.max_open_positions,
            can_open_new_trade=can_trade,
            reasons=reasons
        )

    def calculate_trailing_stop(
        self,
        direction: str,
        entry_price: float,
        current_price: float,
        current_stop_loss: float,
        trailing_step_pct: float = 0.5
    ) -> float:
        """
        Dynamically trails stop-loss as the trade progresses in favor of the position.
        Locking in profits while never moving the stop-loss backwards against the position.
        """
        if direction.upper() == "BUY":
            # If price moved up by step %, advance stop-loss
            gain = current_price - entry_price
            if gain > 0:
                proposed_stop = current_price - (entry_price * (trailing_step_pct / 100.0))
                # Only ratchet upward
                return round(max(current_stop_loss, proposed_stop), 2)
            return current_stop_loss
        else: # SELL / SHORT
            drop = entry_price - current_price
            if drop > 0:
                proposed_stop = current_price + (entry_price * (trailing_step_pct / 100.0))
                # Only ratchet downward
                return round(min(current_stop_loss, proposed_stop), 2)
            return current_stop_loss

    def set_emergency_stop(self, active: bool):
        self.emergency_stop = active
        logger.warning(f"Emergency stop status changed to: {active}")

risk_engine = RiskManagementEngine()
