"""
Brokerage and regulatory charges calculator for Angel One (NSE Equity Intraday & NFO Options).
Used to verify net profit after charges before placing automated or manual trades.
"""
from typing import Dict


def calculate_equity_intraday_charges(entry_price: float, exit_price: float, quantity: int) -> Dict[str, float]:
    """Calculates round-trip Angel One NSE Equity Intraday charges (entry + exit)."""
    buy_val = entry_price * quantity
    sell_val = exit_price * quantity
    turnover = buy_val + sell_val

    # Angel One: ₹20 flat or 0.03% whichever is lower per order (2 orders = entry + exit)
    brokerage_entry = min(20.0, round(buy_val * 0.0003, 2))
    brokerage_exit = min(20.0, round(sell_val * 0.0003, 2))
    brokerage = round(brokerage_entry + brokerage_exit, 2)

    stt = round(sell_val * 0.00025, 2)              # 0.025% on sell side
    exchange_txn = round(turnover * 0.0000307, 2)   # ~0.00307% NSE equity
    sebi = round(turnover * 0.000001, 2)            # ₹10 per crore
    stamp_duty = round(buy_val * 0.00003, 2)        # 0.003% on buy side
    gst = round((brokerage + exchange_txn + sebi) * 0.18, 2)
    total = round(brokerage + stt + exchange_txn + sebi + stamp_duty + gst, 2)

    return {
        "brokerage": brokerage,
        "stt": stt,
        "exchange_txn": exchange_txn,
        "sebi": sebi,
        "stamp_duty": stamp_duty,
        "gst": gst,
        "total_charges": total,
    }


def calculate_fno_option_charges(
    entry_premium: float,
    exit_premium: float,
    quantity: int,
    legs: int = 1,
) -> Dict[str, float]:
    """
    Calculates round-trip Angel One NFO Options charges.
    legs=1 -> single option buy/sell (2 orders: entry + exit = ₹40 brokerage)
    legs=2 -> 2-leg debit/credit spread (4 orders: 2 entry + 2 exit = ₹80 brokerage)
    """
    buy_val = entry_premium * quantity * legs
    sell_val = exit_premium * quantity * legs
    turnover = buy_val + sell_val

    orders = 2 * max(1, legs)
    brokerage = round(20.0 * orders, 2)
    stt = round(sell_val * 0.001, 2)                # 0.1% on option sell side
    exchange_txn = round(turnover * 0.0003503, 2)   # ~0.03503% NSE options
    sebi = round(turnover * 0.000001, 2)
    stamp_duty = round(buy_val * 0.00003, 2)        # 0.003% on buy side
    gst = round((brokerage + exchange_txn + sebi) * 0.18, 2)
    total = round(brokerage + stt + exchange_txn + sebi + stamp_duty + gst, 2)

    return {
        "brokerage": brokerage,
        "stt": stt,
        "exchange_txn": exchange_txn,
        "sebi": sebi,
        "stamp_duty": stamp_duty,
        "gst": gst,
        "total_charges": total,
    }


def check_equity_net_viability(
    direction: str,
    entry_price: float,
    stop_loss: float,
    target: float,
    quantity: int,
    min_net_profit: float = 100.0,
    min_net_rr: float = 1.2,
) -> Dict[str, object]:
    """Verifies whether target profit minus round-trip charges meets minimum net profit."""
    if quantity <= 0 or entry_price <= 0:
        return {"viable": False, "net_target_profit": 0.0, "total_charges": 0.0, "reason": "Invalid quantity or price"}

    charges = calculate_equity_intraday_charges(entry_price, target, quantity)["total_charges"]
    gross_reward = abs(target - entry_price) * quantity
    gross_risk = abs(entry_price - stop_loss) * quantity
    net_reward = round(gross_reward - charges, 2)
    net_risk = round(gross_risk + charges, 2)
    net_rr = round(net_reward / net_risk, 2) if net_risk > 0 else 0.0

    if net_reward < min_net_profit:
        return {
            "viable": False,
            "net_target_profit": net_reward,
            "total_charges": charges,
            "net_rr": net_rr,
            "reason": f"Net target profit ₹{net_reward:.2f} (after ₹{charges:.2f} charges) is below ₹{min_net_profit:.0f} minimum",
        }
    if net_rr < min_net_rr:
        return {
            "viable": False,
            "net_target_profit": net_reward,
            "total_charges": charges,
            "net_rr": net_rr,
            "reason": f"Net R:R {net_rr:.2f} after charges is below {min_net_rr:.2f}",
        }

    return {
        "viable": True,
        "net_target_profit": net_reward,
        "total_charges": charges,
        "net_rr": net_rr,
        "reason": "OK",
    }
