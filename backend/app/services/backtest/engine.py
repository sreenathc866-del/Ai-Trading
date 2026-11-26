import math
import logging
from typing import List, Dict, Any, Optional
import pandas as pd
import numpy as np

from app.schemas.backtest import BacktestRequest, BacktestTradeRecord, BacktestPerformanceReport
from app.services.technical.indicators import TechnicalIndicators
from app.services.broker.angel_one import angel_broker
from app.services.broker.instruments import get_symbol_meta

logger = logging.getLogger(__name__)

class HistoricalBacktestingEngine:
    """
    Historical Strategy Simulation Engine.
    Simulates walk-forward execution without look-ahead bias:
    - Enforces strict 0.5% risk position sizing.
    - Incorporates realistic slippage (0.05%) and exchange brokerage (₹40 round-trip + 0.02% taxes).
    - Calculates Sharpe Ratio, Profit Factor, Max Drawdown, and Win Rate.
    """

    @classmethod
    def run_backtest(cls, req: BacktestRequest) -> BacktestPerformanceReport:
        meta = get_symbol_meta(req.symbol)
        token = meta["token"] if meta else "0"
        exchange = meta["exchange"] if meta else "NSE"

        # 1. Fetch Historical Bars
        raw_df = angel_broker.get_historical_data(
            symbol=req.symbol,
            token=token,
            exchange=exchange,
            interval=req.timeframe,
            from_date=req.start_date,
            to_date=req.end_date
        )

        if len(raw_df) < 30:
            raise ValueError(f"Insufficient historical data bars for {req.symbol} (minimum 30 bars required).")

        # 2. Apply Technical Indicators
        df = TechnicalIndicators.apply_all_indicators(raw_df)

        capital = req.initial_capital
        current_capital = capital
        trades: List[BacktestTradeRecord] = []
        equity_curve = [capital]
        peak_capital = capital
        max_drawdown = 0.0
        total_costs = 0.0

        in_position = False
        pos_direction = "BUY"
        pos_entry = 0.0
        pos_stop = 0.0
        pos_target = 0.0
        pos_qty = 0
        pos_entry_time = ""

        # Walk-forward bar-by-bar simulation (prevents look-ahead bias)
        for i in range(25, len(df)):
            current_bar = df.iloc[i]
            prev_bar = df.iloc[i - 1]

            # If in position, check for exit triggers first
            if in_position:
                exit_price = None
                exit_reason = ""

                if pos_direction == "BUY":
                    if current_bar['low'] <= pos_stop:
                        exit_price = pos_stop
                        exit_reason = "STOP_LOSS_HIT"
                    elif current_bar['high'] >= pos_target:
                        exit_price = pos_target
                        exit_reason = "TARGET_HIT"
                else: # SELL
                    if current_bar['high'] >= pos_stop:
                        exit_price = pos_stop
                        exit_reason = "STOP_LOSS_HIT"
                    elif current_bar['low'] <= pos_target:
                        exit_price = pos_target
                        exit_reason = "TARGET_HIT"

                if exit_price:
                    # Transaction costs & slippage
                    slippage = exit_price * 0.0005 if req.include_costs else 0.0
                    brokerage = 40.0 if req.include_costs else 0.0
                    taxes = (exit_price * pos_qty * 0.0002) if req.include_costs else 0.0
                    total_fee = brokerage + taxes
                    total_costs += total_fee

                    adjusted_exit = exit_price - slippage if pos_direction == "BUY" else exit_price + slippage

                    gross_pnl = (adjusted_exit - pos_entry) * pos_qty if pos_direction == "BUY" else (pos_entry - adjusted_exit) * pos_qty
                    net_pnl = round(gross_pnl - total_fee, 2)
                    current_capital += net_pnl

                    trades.append(
                        BacktestTradeRecord(
                            trade_id=len(trades) + 1,
                            symbol=req.symbol,
                            direction=pos_direction,
                            entry_time=str(pos_entry_time),
                            exit_time=str(current_bar['timestamp']),
                            entry_price=round(pos_entry, 2),
                            exit_price=round(adjusted_exit, 2),
                            quantity=pos_qty,
                            stop_loss=round(pos_stop, 2),
                            target=round(pos_target, 2),
                            gross_pnl=round(gross_pnl, 2),
                            net_pnl=net_pnl,
                            return_pct=round((net_pnl / (pos_entry * pos_qty)) * 100, 2),
                            exit_reason=exit_reason
                        )
                    )

                    equity_curve.append(current_capital)
                    if current_capital > peak_capital:
                        peak_capital = current_capital
                    dd = (peak_capital - current_capital) / peak_capital * 100.0
                    if dd > max_drawdown:
                        max_drawdown = dd

                    in_position = False
                continue

            # Signal Generation Logic (EMA Crossover + RSI Momentum Filter)
            bullish_setup = (
                current_bar['close'] > current_bar['ema_20'] and
                prev_bar['close'] <= prev_bar['ema_20'] and
                current_bar['ema_20'] > current_bar['ema_50'] and
                50 <= current_bar['rsi'] <= 68
            )

            bearish_setup = (
                current_bar['close'] < current_bar['ema_20'] and
                prev_bar['close'] >= prev_bar['ema_20'] and
                current_bar['ema_20'] < current_bar['ema_50'] and
                32 <= current_bar['rsi'] <= 50
            )

            if bullish_setup or bearish_setup:
                pos_direction = "BUY" if bullish_setup else "SELL"
                entry = current_bar['close']
                atr = current_bar['atr']

                # Stop loss based on 1.5 ATR
                risk_dist = atr * 1.5
                if pos_direction == "BUY":
                    stop = entry - risk_dist
                    target = entry + (risk_dist * req.min_risk_reward_ratio)
                else:
                    stop = entry + risk_dist
                    target = entry - (risk_dist * req.min_risk_reward_ratio)

                # Strict 0.5% position sizing
                max_risk_amount = current_capital * (req.risk_per_trade_pct / 100.0)
                qty = int(max_risk_amount / risk_dist)

                if qty > 0:
                    in_position = True
                    pos_entry = entry
                    pos_stop = stop
                    pos_target = target
                    pos_qty = qty
                    pos_entry_time = str(current_bar['timestamp'])

        # Performance Calculations
        wins = [t.net_pnl for t in trades if t.net_pnl > 0]
        losses = [abs(t.net_pnl) for t in trades if t.net_pnl <= 0]

        total_trades = len(trades)
        winning_trades = len(wins)
        losing_trades = len(losses)
        win_rate = round((winning_trades / total_trades * 100.0), 2) if total_trades > 0 else 0.0

        gross_profit = sum(wins)
        gross_loss = sum(losses)
        profit_factor = round(gross_profit / (gross_loss + 1e-9), 2) if gross_loss > 0 else (gross_profit if gross_profit > 0 else 1.0)

        net_profit = round(current_capital - capital, 2)
        return_pct = round((net_profit / capital) * 100.0, 2)

        # Annualized Sharpe approximation
        if len(trades) > 2:
            pnl_returns = [t.return_pct / 100.0 for t in trades]
            mean_ret = np.mean(pnl_returns)
            std_ret = np.std(pnl_returns)
            sharpe = round((mean_ret / (std_ret + 1e-9)) * math.sqrt(252), 2)
        else:
            sharpe = 0.0

        return BacktestPerformanceReport(
            symbol=req.symbol,
            strategy_name=req.strategy_name,
            timeframe=req.timeframe,
            initial_capital=capital,
            final_capital=round(current_capital, 2),
            net_profit=net_profit,
            return_on_capital_pct=return_pct,
            total_trades=total_trades,
            winning_trades=winning_trades,
            losing_trades=losing_trades,
            win_rate=win_rate,
            profit_factor=profit_factor,
            max_drawdown_pct=round(max_drawdown, 2),
            sharpe_ratio=sharpe,
            avg_win_trade=round(np.mean(wins), 2) if wins else 0.0,
            avg_loss_trade=round(np.mean(losses), 2) if losses else 0.0,
            total_transaction_costs=round(total_costs, 2),
            trades=trades
        )

backtest_engine = HistoricalBacktestingEngine()
