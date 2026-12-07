"""
F&O (Options) Engine for NIFTY & BANKNIFTY:
- Loads & caches Angel One NFO Scrip Master (strikes, expiries, lot sizes, tokens)
- Builds live Option Chain (with real Angel One MarketData quotes when connected, realistic fallback otherwise)
- Generates AI Debit Spread setups (Bull Call Spread / Bear Put Spread)
- Manages separate F&O positions, P&L, charges, SL/Target, 15:10 IST exit, and custom rupee Max Loss auto-lock
"""
import json
import logging
import math
import os
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import requests

from app.services.broker.angel_live import angel_live_broker
from app.services.broker.angel_one import angel_broker
from app.services.broker.charges import calculate_fno_option_charges
from app.services.broker.instruments import get_symbol_meta

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))
SCRIP_MASTER_URL = "https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json"
CACHE_PATH = os.path.join(tempfile.gettempdir(), "angel_nfo_optidx_cache.json")


class FnoEngine:
    def __init__(self):
        self._instruments_cache: Dict[str, List[Dict[str, Any]]] = {}
        self._cache_loaded_at: float = 0.0

        # Separate F&O ledger (never mixed with Stocks/Equity)
        self.positions: Dict[str, Dict[str, Any]] = {}
        self.history: List[Dict[str, Any]] = []

        # User-typed Custom Max Loss, Profit Target & Max Capital for F&O
        self.max_loss_inr: float = 1000.0
        self.profit_target_inr: float = 1500.0
        self.max_capital_inr: float = 0.0  # 0 = use full available Demat balance
        self.locked_for_day: bool = False
        self.lock_reason: Optional[str] = None
        self.auto_trade_active: bool = False
        self.max_trades_per_day: int = 7
        self.last_auto_message: str = ""
        # Execution Mode: "LIVE" (real Angel One NFO orders) or "PAPER" (simulated with live quotes)
        self.execution_mode: str = "LIVE"
        self._last_live_order_attempt_ts: float = 0.0
        self._last_sl_exit_ts: float = 0.0
        self.approved_risk_date: Optional[str] = None

    def _lookup_nfo_token(self, symbol: str) -> str:
        target = symbol.upper().strip()
        master = self._ensure_instruments()
        for lst in master.values():
            for item in lst:
                if str(item.get("symbol", "")).upper() == target:
                    return str(item.get("token", ""))
        return ""

    def _effective_execution_mode(self) -> str:
        if self.execution_mode == "LIVE" and angel_live_broker.is_connected():
            return "LIVE"
        return "PAPER"

    # ------------------------------------------------------------------
    # 1. NFO Scrip Master Loading & Expiry Helpers
    # ------------------------------------------------------------------
    def _ensure_instruments(self) -> Dict[str, List[Dict[str, Any]]]:
        now = time.time()
        if self._instruments_cache and (now - self._cache_loaded_at) < 43200:
            return self._instruments_cache

        # Try loading local filtered cache if < 12 hours old
        if os.path.exists(CACHE_PATH) and (now - os.path.getmtime(CACHE_PATH)) < 43200:
            try:
                with open(CACHE_PATH, "r", encoding="utf-8") as f:
                    self._instruments_cache = json.load(f)
                    self._cache_loaded_at = now
                    if self._instruments_cache:
                        return self._instruments_cache
            except Exception:
                pass

        # Download & filter NFO OPTIDX for NIFTY and BANKNIFTY
        try:
            resp = requests.get(SCRIP_MASTER_URL, timeout=15)
            if resp.status_code == 200:
                raw = resp.json()
                grouped: Dict[str, List[Dict[str, Any]]] = {"NIFTY": [], "BANKNIFTY": []}
                for row in raw:
                    if row.get("exch_seg") != "NFO" or row.get("instrumenttype") != "OPTIDX":
                        continue
                    name = str(row.get("name", "")).upper()
                    if name not in grouped:
                        continue
                    sym = str(row.get("symbol", ""))
                    opt_type = "CE" if sym.endswith("CE") else "PE" if sym.endswith("PE") else ""
                    if not opt_type:
                        continue
                    # Angel One stores strike * 100 in scrip master
                    raw_strike = float(row.get("strike") or 0)
                    strike = round(raw_strike / 100.0, 2) if raw_strike > 100000 else round(raw_strike, 2)
                    grouped[name].append({
                        "token": str(row.get("token", "")),
                        "symbol": sym,
                        "name": name,
                        "expiry": str(row.get("expiry", "")),
                        "strike": strike,
                        "option_type": opt_type,
                        "lotsize": int(float(row.get("lotsize") or (75 if name == "NIFTY" else 30))),
                    })
                self._instruments_cache = grouped
                self._cache_loaded_at = now
                try:
                    with open(CACHE_PATH, "w", encoding="utf-8") as f:
                        json.dump(grouped, f)
                except Exception:
                    pass
                logger.info(f"Loaded NFO OPTIDX master: NIFTY={len(grouped['NIFTY'])}, BANKNIFTY={len(grouped['BANKNIFTY'])}")
                return grouped
        except Exception as e:
            logger.warning(f"Could not download Angel One NFO Scrip Master (using fallback): {e}")

        return self._instruments_cache

    def _default_expiries(self) -> List[str]:
        """Generates next 3 Thursdays as fallback expiry labels."""
        today = datetime.now(IST).date()
        expiries = []
        d = today
        while len(expiries) < 3:
            if d.weekday() == 3 and d >= today:  # Thursday
                expiries.append(d.strftime("%d%b%Y").upper())
            d += timedelta(days=1)
        return expiries

    def get_expiries(self, index_name: str = "NIFTY") -> List[str]:
        idx = index_name.upper()
        master = self._ensure_instruments().get(idx, [])
        if not master:
            return self._default_expiries()

        today = datetime.now(IST).date()
        parsed = []
        seen = set()
        for item in master:
            exp = item.get("expiry", "")
            if not exp or exp in seen:
                continue
            try:
                dt = datetime.strptime(exp, "%d%b%Y").date()
                if dt >= today:
                    seen.add(exp)
                    parsed.append((dt, exp))
            except Exception:
                continue
        parsed.sort(key=lambda x: x[0])
        return [p[1] for p in parsed[:6]] or self._default_expiries()

    def get_spot_price(self, index_name: str = "NIFTY") -> Dict[str, Any]:
        idx_key = "NIFTY 50" if index_name.upper() == "NIFTY" else "BANKNIFTY"
        meta = get_symbol_meta(idx_key)
        fallback = 24180.0 if index_name.upper() == "NIFTY" else 51890.0
        if meta:
            try:
                q = angel_broker.get_quote(idx_key, meta["token"], meta["exchange"])
                if q and q.get("ltp", 0) > 0:
                    return {
                        "spot": float(q["ltp"]),
                        "change": float(q.get("change", 0.0)),
                        "percent_change": float(q.get("percent_change", 0.0)),
                    }
            except Exception:
                pass
        return {"spot": fallback, "change": 0.0, "percent_change": 0.0}

    # ------------------------------------------------------------------
    # 2. Live Option Chain
    # ------------------------------------------------------------------
    def _estimate_option_premium(self, spot: float, strike: float, opt_type: str, step: int) -> float:
        intrinsic = max(0.0, spot - strike) if opt_type == "CE" else max(0.0, strike - spot)
        dist = abs(spot - strike)
        base_tv = max(8.0, (step * 2.2) * math.exp(-dist / (step * 3.2)))
        return round(intrinsic + base_tv, 2)

    def get_option_chain(self, index_name: str = "NIFTY", expiry: Optional[str] = None) -> Dict[str, Any]:
        idx = "BANKNIFTY" if "BANK" in index_name.upper() else "NIFTY"
        step = 100 if idx == "BANKNIFTY" else 50
        default_lot = 30 if idx == "BANKNIFTY" else 75

        expiries = self.get_expiries(idx)
        active_expiry = expiry if (expiry and expiry in expiries) else expiries[0]

        spot_info = self.get_spot_price(idx)
        spot = spot_info["spot"]
        atm_strike = round(spot / step) * step
        strikes = [atm_strike + (i * step) for i in range(-6, 7)]

        master = self._ensure_instruments().get(idx, [])
        contract_map: Dict[tuple, Dict[str, Any]] = {}
        lot_size = default_lot
        for item in master:
            if item.get("expiry") == active_expiry and item.get("strike") in strikes:
                contract_map[(float(item["strike"]), item["option_type"])] = item
                lot_size = int(item.get("lotsize") or default_lot)

        # Fetch live MarketData quotes from Angel One in 1 batch if connected
        live_quotes: Dict[str, Dict[str, Any]] = {}
        if angel_live_broker.is_connected() and angel_live_broker.smart_api and contract_map:
            tokens = [c["token"] for c in contract_map.values() if c.get("token")]
            if tokens:
                try:
                    resp = angel_live_broker.smart_api.getMarketData("FULL", {"NFO": tokens[:30]})
                    if isinstance(resp, dict) and resp.get("status"):
                        for item in resp.get("data", {}).get("fetched", []):
                            tok = str(item.get("symbolToken", ""))
                            live_quotes[tok] = {
                                "ltp": float(item.get("ltp") or 0.0),
                                "oi": int(float(item.get("opnInterest") or 0)),
                                "change_pct": float(item.get("percentChange") or 0.0),
                            }
                except Exception as e:
                    logger.debug(f"Option chain live batch quote skipped: {e}")

        rows = []
        for s in strikes:
            ce_meta = contract_map.get((float(s), "CE"), {})
            pe_meta = contract_map.get((float(s), "PE"), {})
            ce_tok = ce_meta.get("token", f"SYN_{idx}_{active_expiry}_{int(s)}CE")
            pe_tok = pe_meta.get("token", f"SYN_{idx}_{active_expiry}_{int(s)}PE")

            ce_live = live_quotes.get(ce_tok, {})
            pe_live = live_quotes.get(pe_tok, {})

            ce_ltp = ce_live.get("ltp") or self._estimate_option_premium(spot, s, "CE", step)
            pe_ltp = pe_live.get("ltp") or self._estimate_option_premium(spot, s, "PE", step)

            rows.append({
                "strike": s,
                "is_atm": s == atm_strike,
                "ce": {
                    "symbol": ce_meta.get("symbol", f"{idx}{active_expiry}{int(s)}CE"),
                    "token": ce_tok,
                    "ltp": round(float(ce_ltp), 2),
                    "oi": ce_live.get("oi") or int(max(120000, 2800000 - abs(s - atm_strike) * 4200)),
                    "change_pct": ce_live.get("change_pct", 0.0),
                },
                "pe": {
                    "symbol": pe_meta.get("symbol", f"{idx}{active_expiry}{int(s)}PE"),
                    "token": pe_tok,
                    "ltp": round(float(pe_ltp), 2),
                    "oi": pe_live.get("oi") or int(max(120000, 2600000 - abs(s - atm_strike) * 3900)),
                    "change_pct": pe_live.get("change_pct", 0.0),
                },
            })

        return {
            "index": idx,
            "spot": round(spot, 2),
            "spot_change": round(spot_info["change"], 2),
            "spot_change_pct": round(spot_info["percent_change"], 2),
            "atm_strike": atm_strike,
            "lot_size": lot_size,
            "expiry": active_expiry,
            "expiries": expiries,
            "is_live": bool(live_quotes),
            "rows": rows,
        }

    # ------------------------------------------------------------------
    # 3. AI Debit Spread Signal Generator (Low-Loss, Capped-Risk)
    # ------------------------------------------------------------------
    def get_ai_spread_signal(self, index_name: str = "NIFTY", expiry: Optional[str] = None) -> Dict[str, Any]:
        from app.services.technical.engine import technical_engine

        idx = "BANKNIFTY" if "BANK" in index_name.upper() else "NIFTY"
        idx_key = "NIFTY 50" if idx == "NIFTY" else "BANKNIFTY"
        step = 100 if idx == "BANKNIFTY" else 50
        spread_width = 300 if idx == "BANKNIFTY" else 150

        chain = self.get_option_chain(idx, expiry)
        lot_size = chain["lot_size"]
        atm = chain["atm_strike"]

        # Analyze underlying index trend using technical engine
        meta = get_symbol_meta(idx_key)
        trend = "NEUTRAL"
        score = 50
        reasons = []
        if meta:
            try:
                df = angel_broker.get_historical_data(idx_key, meta["token"], meta["exchange"], interval="FIFTEEN_MINUTE")
                tech = technical_engine.analyze_stock(idx_key, df)
                trend = str(tech.get("technical_bias", "NEUTRAL"))
                score = int(tech.get("alignment_score", 50))
                reasons = list(tech.get("technical_reasons", []))[:3]
            except Exception as e:
                logger.warning(f"Index tech analysis fallback for {idx_key}: {e}")

        conviction = score if trend == "BULLISH" else (100 - score) if trend == "BEARISH" else score
        direction = "BULLISH" if trend == "BULLISH" else "BEARISH" if trend == "BEARISH" else "BULLISH"
        spread_type = "BULL_CALL_SPREAD" if direction == "BULLISH" else "BEAR_PUT_SPREAD"
        opt_type = "CE" if direction == "BULLISH" else "PE"

        buy_strike = atm
        sell_strike = atm + spread_width if direction == "BULLISH" else atm - spread_width

        row_map = {r["strike"]: r for r in chain["rows"]}
        buy_row = row_map.get(buy_strike) or chain["rows"][len(chain["rows"]) // 2]
        sell_row = row_map.get(sell_strike) or (
            chain["rows"][-1] if direction == "BULLISH" else chain["rows"][0]
        )

        buy_leg = buy_row["ce"] if opt_type == "CE" else buy_row["pe"]
        sell_leg = sell_row["ce"] if opt_type == "CE" else sell_row["pe"]

        net_premium = round(max(12.0, buy_leg["ltp"] - sell_leg["ltp"]), 2)
        net_cost = round(net_premium * lot_size, 2)

        # Risk & Target anchored to small loss & 1.8x+ net reward
        sl_pts = round(max(6.0, min(net_premium * 0.25, 600.0 / lot_size)), 2)
        tgt_pts = round(max(sl_pts * 1.9, min(net_premium * 0.45, 1300.0 / lot_size)), 2)

        sl_premium = round(max(1.0, net_premium - sl_pts), 2)
        tgt_premium = round(net_premium + tgt_pts, 2)

        charges = calculate_fno_option_charges(net_premium, tgt_premium, lot_size, legs=2)["total_charges"]
        max_loss_inr = round((sl_pts * lot_size) + charges, 2)
        target_profit_inr = round((tgt_pts * lot_size) - charges, 2)

        actionable = trend in ("BULLISH", "BEARISH") and conviction >= 60

        return {
            "index": idx,
            "expiry": chain["expiry"],
            "lot_size": lot_size,
            "spot": chain["spot"],
            "trend": trend,
            "setup_score": conviction,
            "actionable": actionable,
            "strategy_name": spread_type,
            "title": f"{'Bull Call Spread' if spread_type == 'BULL_CALL_SPREAD' else 'Bear Put Spread'} ({idx} {chain['expiry']})",
            "buy_leg": {
                "symbol": buy_leg["symbol"],
                "token": buy_leg["token"],
                "strike": buy_row["strike"],
                "option_type": opt_type,
                "ltp": buy_leg["ltp"],
            },
            "sell_leg": {
                "symbol": sell_leg["symbol"],
                "token": sell_leg["token"],
                "strike": sell_row["strike"],
                "option_type": opt_type,
                "ltp": sell_leg["ltp"],
            },
            "net_entry_premium": net_premium,
            "stop_loss_premium": sl_premium,
            "target_premium": tgt_premium,
            "net_cost_inr": net_cost,
            "estimated_charges": charges,
            "risk_inr": max_loss_inr,
            "reward_inr": target_profit_inr,
            "risk_reward": round(target_profit_inr / max_loss_inr, 2) if max_loss_inr > 0 else 0.0,
            "reasons": reasons or [f"{idx} structure aligned ({trend})"],
        }

    # ------------------------------------------------------------------
    # 4. Separate F&O Order Execution, Monitoring & Custom Max-Loss Lock
    # ------------------------------------------------------------------
    def _update_lock_if_breached(self, total_m2m: float) -> None:
        current_loss = abs(min(total_m2m, 0.0))
        if self.max_loss_inr > 0 and current_loss >= self.max_loss_inr:
            if any(p["status"] == "OPEN" for p in self.positions.values()):
                self.exit_all_positions(reason="FNO_MAX_LOSS_HIT")
            self.locked_for_day = True
            self.auto_trade_active = False
            self.lock_reason = f"F&O Max Loss limit ₹{self.max_loss_inr:,.0f} reached (Loss: ₹{current_loss:,.2f}). F&O trading locked for today."

    def set_risk_limits(
        self,
        max_loss_inr: float,
        profit_target_inr: Optional[float] = None,
        auto_trade_active: Optional[bool] = None,
        execution_mode: Optional[str] = None,
        max_capital_inr: Optional[float] = None,
    ) -> Dict[str, Any]:
        if max_loss_inr > 0:
            self.max_loss_inr = float(max_loss_inr)
        if profit_target_inr is not None and profit_target_inr >= 0:
            self.profit_target_inr = float(profit_target_inr)
        if max_capital_inr is not None and max_capital_inr >= 0:
            self.max_capital_inr = float(max_capital_inr)
        if execution_mode and execution_mode.upper() in ("LIVE", "PAPER"):
            self.execution_mode = execution_mode.upper()
        if auto_trade_active is not None:
            self.auto_trade_active = bool(auto_trade_active) and not self.locked_for_day

        # Re-evaluate lock immediately against current P&L (only Max Loss locks trading; profit never blocks)
        summary = self.get_summary()
        total_m2m = summary["today_realized_pnl"] + summary["unrealized_pnl"]
        if self.max_loss_inr > 0 and abs(min(total_m2m, 0.0)) < self.max_loss_inr:
            self.locked_for_day = False
            self.lock_reason = None
        else:
            self._update_lock_if_breached(total_m2m)

        return self.get_summary()

    def place_spread_order(
        self,
        index_name: str,
        expiry: str,
        strategy_name: str,
        buy_symbol: str,
        sell_symbol: str,
        net_entry_premium: float,
        stop_loss_premium: float,
        target_premium: float,
        lots: int = 1,
        lot_size: int = 75,
        source: str = "MANUAL",
    ) -> Dict[str, Any]:
        if self.locked_for_day:
            raise ValueError(self.lock_reason or "F&O trading is locked for today.")

        open_count = sum(1 for p in self.positions.values() if p["status"] == "OPEN")
        if open_count >= 2:
            raise ValueError("Maximum 2 open F&O positions allowed at once.")

        qty = max(1, lots) * lot_size
        is_live_exec = self._effective_execution_mode() == "LIVE"
        buy_token = self._lookup_nfo_token(buy_symbol)
        sell_token = self._lookup_nfo_token(sell_symbol)
        actual_entry = net_entry_premium
        actual_sl = stop_loss_premium
        actual_tgt = target_premium

        if is_live_exec:
            from app.schemas.broker import LiveOrderRequest
            if not buy_token or not sell_token:
                raise ValueError(f"Missing NFO token for {buy_symbol} or {sell_symbol}. Refresh Option Chain.")

            # 1. Place BUY leg first (hedge protection)
            buy_res = angel_live_broker.place_order(LiveOrderRequest(
                symbol=buy_symbol,
                token=buy_token,
                exchange="NFO",
                transaction_type="BUY",
                order_type="MARKET",
                product_type="INTRADAY",
                price=net_entry_premium,
                quantity=qty,
                stop_loss=stop_loss_premium,
                target=target_premium,
                strategy_tag="FNOSPREAD",
            ))
            time.sleep(0.3)
            buy_chk = angel_live_broker.get_order_status(buy_res.order_id)
            if buy_chk.get("is_rejected"):
                raise ValueError(f"Angel One RMS rejected BUY {buy_symbol}: {buy_chk.get('text') or 'Insufficient margin'}")
            buy_fill = float(buy_chk.get("average_price") or 0.0)

            # 2. Place SELL leg second
            sell_res = angel_live_broker.place_order(LiveOrderRequest(
                symbol=sell_symbol,
                token=sell_token,
                exchange="NFO",
                transaction_type="SELL",
                order_type="MARKET",
                product_type="INTRADAY",
                price=0.0,
                quantity=qty,
                stop_loss=0.0,
                target=0.0,
                strategy_tag="FNOSPREAD",
            ))
            time.sleep(0.8)
            sell_chk = angel_live_broker.get_order_status(sell_res.order_id)
            if sell_chk.get("is_rejected"):
                # Roll back BUY leg immediately so no unintended naked position remains
                try:
                    angel_live_broker.place_order(LiveOrderRequest(
                        symbol=buy_symbol,
                        token=buy_token,
                        exchange="NFO",
                        transaction_type="SELL",
                        order_type="MARKET",
                        product_type="INTRADAY",
                        price=0.0,
                        quantity=qty,
                        stop_loss=0.0,
                        target=0.0,
                        strategy_tag="FNOROLLBACK",
                    ))
                except Exception:
                    pass
                raise ValueError(f"Angel One RMS rejected SELL {sell_symbol} (BUY leg rolled back): {sell_chk.get('text') or 'Insufficient margin'}")

            sell_fill = float(sell_chk.get("average_price") or 0.0)
            if buy_fill > 0 and sell_fill > 0:
                actual_entry = round(max(1.0, buy_fill - sell_fill), 2)
                sl_diff = max(4.0, net_entry_premium - stop_loss_premium)
                tgt_diff = max(8.0, target_premium - net_entry_premium)
                actual_sl = round(max(1.0, actual_entry - sl_diff), 2)
                actual_tgt = round(actual_entry + tgt_diff, 2)

        charges = calculate_fno_option_charges(actual_entry, actual_entry, qty, legs=2)["total_charges"]
        pos_id = f"{'LIVEFNO' if is_live_exec else 'FNO'}_{uuid.uuid4().hex[:8].upper()}"
        label = f"{index_name} {buy_symbol[-7:]} / {sell_symbol[-7:]} SPREAD"

        pos = {
            "id": pos_id,
            "symbol": label,
            "underlying": index_name,
            "expiry": expiry,
            "buy_symbol": buy_symbol,
            "sell_symbol": sell_symbol,
            "buy_token": buy_token,
            "sell_token": sell_token,
            "is_live": is_live_exec,
            "direction": "BUY",
            "lots": lots,
            "lot_size": lot_size,
            "quantity": qty,
            "legs": 2,
            "entry_price": round(actual_entry, 2),
            "current_price": round(actual_entry, 2),
            "stop_loss": round(actual_sl, 2),
            "target": round(actual_tgt, 2),
            "unrealized_pnl": round(-charges, 2),
            "unrealized_pnl_pct": round((-charges / max(1.0, actual_entry * qty)) * 100.0, 2),
            "brokerage_cost": charges,
            "slippage_cost": 0.0,
            "status": "OPEN",
            "segment": "FNO",
            "strategy_name": f"{strategy_name}_{'LIVE' if is_live_exec else 'PAPER'}_{source}",
            "exit_price": None,
            "realized_pnl": None,
            "exit_reason": None,
            "opened_at": datetime.utcnow().isoformat(),
            "closed_at": None,
        }
        self.positions[pos_id] = pos
        return pos

    def place_single_order(
        self,
        symbol: str,
        direction: str,
        entry_price: float,
        stop_loss: float,
        target: float,
        lots: int = 1,
        lot_size: int = 75,
        source: str = "MANUAL",
    ) -> Dict[str, Any]:
        if self.locked_for_day:
            raise ValueError(self.lock_reason or "F&O trading is locked for today.")

        open_count = sum(1 for p in self.positions.values() if p["status"] == "OPEN")
        if open_count >= 2:
            raise ValueError("Maximum 2 open F&O positions allowed at once.")

        qty = max(1, lots) * lot_size
        is_live_exec = self._effective_execution_mode() == "LIVE"
        opt_token = self._lookup_nfo_token(symbol)
        actual_entry = entry_price

        if is_live_exec:
            from app.schemas.broker import LiveOrderRequest
            if not opt_token:
                raise ValueError(f"Missing NFO token for {symbol}. Refresh Option Chain.")
            res = angel_live_broker.place_order(LiveOrderRequest(
                symbol=symbol.upper(),
                token=opt_token,
                exchange="NFO",
                transaction_type=direction.upper(),
                order_type="MARKET",
                product_type="INTRADAY",
                price=entry_price,
                quantity=qty,
                stop_loss=stop_loss,
                target=target,
                strategy_tag="FNOSINGLE",
            ))
            time.sleep(0.3)
            chk = angel_live_broker.get_order_status(res.order_id)
            if chk.get("is_rejected"):
                raise ValueError(f"Angel One RMS rejected {symbol}: {chk.get('text') or 'Insufficient margin'}")
            fill = float(chk.get("average_price") or 0.0)
            if fill > 0:
                actual_entry = round(fill, 2)

        charges = calculate_fno_option_charges(actual_entry, actual_entry, qty, legs=1)["total_charges"]
        pos_id = f"{'LIVEFNO' if is_live_exec else 'FNO'}_{uuid.uuid4().hex[:8].upper()}"

        pos = {
            "id": pos_id,
            "symbol": symbol.upper(),
            "underlying": "BANKNIFTY" if "BANK" in symbol.upper() else "NIFTY",
            "expiry": "",
            "buy_symbol": symbol.upper(),
            "sell_symbol": None,
            "buy_token": opt_token,
            "sell_token": None,
            "is_live": is_live_exec,
            "direction": direction.upper(),
            "lots": lots,
            "lot_size": lot_size,
            "quantity": qty,
            "legs": 1,
            "entry_price": round(actual_entry, 2),
            "current_price": round(actual_entry, 2),
            "stop_loss": round(stop_loss, 2),
            "target": round(target, 2),
            "unrealized_pnl": round(-charges, 2),
            "unrealized_pnl_pct": round((-charges / max(1.0, actual_entry * qty)) * 100.0, 2),
            "brokerage_cost": charges,
            "slippage_cost": 0.0,
            "status": "OPEN",
            "segment": "FNO",
            "strategy_name": f"OPTION_SINGLE_{'LIVE' if is_live_exec else 'PAPER'}_{source}",
            "exit_price": None,
            "realized_pnl": None,
            "exit_reason": None,
            "opened_at": datetime.utcnow().isoformat(),
            "closed_at": None,
        }
        self.positions[pos_id] = pos
        return pos

    def close_position(self, pos_id: str, exit_price: Optional[float] = None, reason: str = "MANUAL_CLOSE") -> Dict[str, Any]:
        pos = self.positions.get(pos_id)
        if not pos or pos["status"] != "OPEN":
            raise ValueError(f"F&O position {pos_id} not found or already closed.")

        # Execute real Angel One square-off if this is a LIVE NFO position
        if pos.get("is_live") and angel_live_broker.is_connected():
            from app.schemas.broker import LiveOrderRequest
            qty = int(pos["quantity"])
            # For 2-leg spreads, buy back the SELL leg FIRST to free margin, then sell the BUY leg
            if pos.get("legs", 1) == 2 and pos.get("sell_symbol"):
                sell_tok = pos.get("sell_token") or self._lookup_nfo_token(pos["sell_symbol"])
                if sell_tok:
                    angel_live_broker.place_order(LiveOrderRequest(
                        symbol=pos["sell_symbol"],
                        token=sell_tok,
                        exchange="NFO",
                        transaction_type="BUY",
                        order_type="MARKET",
                        product_type="INTRADAY",
                        price=0.0,
                        quantity=qty,
                        stop_loss=0.0,
                        target=0.0,
                        strategy_tag="FNOEXIT",
                    ))
            buy_tok = pos.get("buy_token") or self._lookup_nfo_token(pos["buy_symbol"])
            if buy_tok:
                rev_side = "SELL" if pos["direction"] == "BUY" else "BUY"
                exit_res = angel_live_broker.place_order(LiveOrderRequest(
                    symbol=pos["buy_symbol"],
                    token=buy_tok,
                    exchange="NFO",
                    transaction_type=rev_side,
                    order_type="MARKET",
                    product_type="INTRADAY",
                    price=0.0,
                    quantity=qty,
                    stop_loss=0.0,
                    target=0.0,
                    strategy_tag="FNOEXIT",
                ))
                if pos.get("legs", 1) == 1:
                    time.sleep(0.3)
                    exit_chk = angel_live_broker.get_order_status(exit_res.order_id)
                    real_exit = float(exit_chk.get("average_price") or 0.0)
                    if real_exit > 0:
                        exit_price = real_exit

        px = float(exit_price if exit_price is not None else pos["current_price"])
        if pos["direction"] == "BUY":
            gross = (px - pos["entry_price"]) * pos["quantity"]
        else:
            gross = (pos["entry_price"] - px) * pos["quantity"]

        charges = calculate_fno_option_charges(pos["entry_price"], px, pos["quantity"], legs=pos.get("legs", 1))["total_charges"]
        net_pnl = round(gross - charges, 2)

        pos["status"] = "CLOSED"
        pos["current_price"] = round(px, 2)
        pos["exit_price"] = round(px, 2)
        pos["brokerage_cost"] = charges
        pos["realized_pnl"] = net_pnl
        pos["unrealized_pnl"] = 0.0
        pos["exit_reason"] = reason
        pos["closed_at"] = datetime.utcnow().isoformat()
        if "STOP_LOSS" in reason.upper():
            self._last_sl_exit_ts = time.time()
        self.history.insert(0, dict(pos))
        del self.positions[pos_id]
        return pos

    def exit_all_positions(self, reason: str = "MANUAL_EXIT_ALL") -> List[Dict[str, Any]]:
        closed = []
        for pos_id in list(self.positions.keys()):
            try:
                closed.append(self.close_position(pos_id, reason=reason))
            except Exception:
                pass
        return closed

    def _refresh_open_position_prices(self) -> None:
        """Fetches live Angel One LTP for all open F&O positions & updates M2M P&L."""
        if not self.positions or not angel_live_broker.is_connected() or not angel_live_broker.smart_api:
            return
        master = self._ensure_instruments()
        sym_to_token: Dict[str, str] = {}
        for lst in master.values():
            for item in lst:
                sym_to_token[str(item.get("symbol", "")).upper()] = str(item.get("token", ""))

        tokens = []
        for pos in self.positions.values():
            b_tok = sym_to_token.get(str(pos.get("buy_symbol", "")).upper())
            s_tok = sym_to_token.get(str(pos.get("sell_symbol") or "").upper())
            if b_tok:
                tokens.append(b_tok)
            if s_tok:
                tokens.append(s_tok)

        if not tokens:
            return

        ltp_by_sym: Dict[str, float] = {}
        try:
            resp = angel_live_broker.smart_api.getMarketData("LTP", {"NFO": list(set(tokens))[:30]})
            if isinstance(resp, dict) and resp.get("status"):
                for item in resp.get("data", {}).get("fetched", []):
                    tsym = str(item.get("tradingSymbol", "")).upper()
                    ltp = float(item.get("ltp") or 0.0)
                    if tsym and ltp > 0:
                        ltp_by_sym[tsym] = ltp
        except Exception as e:
            logger.debug(f"Live F&O LTP refresh skipped: {e}")
            return

        for pos in self.positions.values():
            b_sym = str(pos.get("buy_symbol", "")).upper()
            s_sym = str(pos.get("sell_symbol") or "").upper()
            if pos.get("legs", 1) == 2 and b_sym in ltp_by_sym and s_sym in ltp_by_sym:
                live_px = round(max(0.05, ltp_by_sym[b_sym] - ltp_by_sym[s_sym]), 2)
            elif b_sym in ltp_by_sym:
                live_px = round(ltp_by_sym[b_sym], 2)
            else:
                continue

            pos["current_price"] = live_px
            if pos["direction"] == "BUY":
                gross = (live_px - pos["entry_price"]) * pos["quantity"]
            else:
                gross = (pos["entry_price"] - live_px) * pos["quantity"]
            net_pnl = round(gross - float(pos.get("brokerage_cost") or 0.0), 2)
            pos["unrealized_pnl"] = net_pnl
            denom = max(1.0, pos["entry_price"] * pos["quantity"])
            pos["unrealized_pnl_pct"] = round((net_pnl / denom) * 100.0, 2)

            # 3-Step Trailing Profit Lock: ratchet SL up as profit grows so winners never turn red
            if pos["direction"] == "BUY":
                lock_inr = 0.0
                if net_pnl >= 450.0:
                    lock_inr = 350.0
                elif net_pnl >= 300.0:
                    lock_inr = 200.0
                elif net_pnl >= 180.0:
                    lock_inr = 90.0
                if lock_inr > 0.0:
                    charges_buf = float(pos.get("brokerage_cost") or 60.0)
                    lock_sl = round(pos["entry_price"] + ((lock_inr + charges_buf) / max(1, int(pos["quantity"]))), 2)
                    if lock_sl > float(pos.get("stop_loss") or 0.0):
                        pos["stop_loss"] = lock_sl

    def monitor_positions(self) -> None:
        """Updates live LTP, checks 15:10 IST auto-exit, SL/Target, and custom rupee Max Loss auto-lock."""
        self._refresh_open_position_prices()
        now_ist = datetime.now(IST)
        if (now_ist.hour > 15 or (now_ist.hour == 15 and now_ist.minute >= 10)) and self.positions:
            self.exit_all_positions(reason="INTRADAY_310PM_EXIT")

        for pos_id, pos in list(self.positions.items()):
            ltp = pos["current_price"]
            if pos["direction"] == "BUY":
                if pos["stop_loss"] > 0 and ltp <= pos["stop_loss"]:
                    self.close_position(pos_id, exit_price=pos["stop_loss"], reason="STOP_LOSS_HIT")
                    continue
                if pos["target"] > 0 and ltp >= pos["target"]:
                    self.close_position(pos_id, exit_price=pos["target"], reason="TARGET_HIT")
                    continue
            else:
                if pos["stop_loss"] > 0 and ltp >= pos["stop_loss"]:
                    self.close_position(pos_id, exit_price=pos["stop_loss"], reason="STOP_LOSS_HIT")
                    continue
                if pos["target"] > 0 and ltp <= pos["target"]:
                    self.close_position(pos_id, exit_price=pos["target"], reason="TARGET_HIT")
                    continue

        realized = sum(float(h.get("realized_pnl") or 0.0) for h in self.history)
        unrealized = sum(float(p.get("unrealized_pnl") or 0.0) for p in self.positions.values())
        self._update_lock_if_breached(realized + unrealized)

    def get_day_risk_status(self, index_name: str = "NIFTY") -> Dict[str, Any]:
        """Detects high-risk F&O days (Expiry Day, Big Gap/Move >=1%, or Opening/Closing Volatility)."""
        now_ist = datetime.now(IST)
        today_str = now_ist.strftime("%Y-%m-%d")
        today_exp_fmt = now_ist.strftime("%d%b%Y").upper()

        tags: List[str] = []
        reasons: List[str] = []

        expiries = self.get_expiries(index_name)
        if expiries and expiries[0].upper() == today_exp_fmt:
            tags.append("EXPIRY DAY")
            reasons.append(f"Today ({today_exp_fmt}) is {index_name} Expiry Day — extreme theta decay & wild SL-hunting spikes.")

        spot_info = self.get_spot_price(index_name)
        pct_chg = abs(float(spot_info.get("percent_change") or 0.0))
        if pct_chg >= 1.0:
            tags.append("BIG MOVE / GAP")
            reasons.append(f"{index_name} has moved {pct_chg:.2f}% today — high chance of sideways chop or IV crush.")

        if now_ist.hour == 9 and 15 <= now_ist.minute < 30:
            tags.append("OPENING 15M")
            reasons.append("First 15 minutes (09:15–09:30 IST) have wide spreads and fake breakouts.")
        elif now_ist.hour > 14 or (now_ist.hour == 14 and now_ist.minute >= 30):
            tags.append("LATE SESSION")
            reasons.append("After 2:30 PM IST — limited time for option targets before 3:10 PM square-off.")

        is_high_risk = len(tags) > 0
        approved_today = self.approved_risk_date == today_str

        return {
            "is_high_risk": is_high_risk,
            "approved_today": approved_today,
            "risk_tags": tags,
            "reason": " ".join(reasons) if reasons else "Normal trading day.",
            "date": today_str,
        }

    def approve_risk_day(self) -> Dict[str, Any]:
        today_str = datetime.now(IST).strftime("%Y-%m-%d")
        self.approved_risk_date = today_str
        return self.get_day_risk_status()

    def get_summary(self) -> Dict[str, Any]:
        open_list = list(self.positions.values())
        realized = round(sum(float(h.get("realized_pnl") or 0.0) for h in self.history), 2)
        unrealized = round(sum(float(p.get("unrealized_pnl") or 0.0) for p in open_list), 2)
        wins = sum(1 for h in self.history if float(h.get("realized_pnl") or 0.0) > 0)
        losses = sum(1 for h in self.history if float(h.get("realized_pnl") or 0.0) <= 0)
        total = len(self.history)

        # When LIVE & Angel One connected, sync F&O open/closed status & P&L directly with Angel One NFO book
        if self._effective_execution_mode() == "LIVE":
            try:
                live_book = angel_live_broker.get_live_positions_structured()
                def _is_nfo(p: Dict[str, Any]) -> bool:
                    ex = str(p.get("exchange", "")).upper()
                    tsym = str(p.get("tradingsymbol") or p.get("symbol") or "").upper()
                    return ex == "NFO" or tsym.endswith("CE") or tsym.endswith("PE") or "FUT" in tsym

                nfo_open = [p for p in live_book.get("open_positions", []) if _is_nfo(p)]
                nfo_closed = [p for p in live_book.get("closed_positions", []) if _is_nfo(p)]
                nfo_open_syms = {str(p.get("tradingsymbol", "")).upper() for p in nfo_open}
                nfo_closed_map = {str(p.get("tradingsymbol", "")).upper(): p for p in nfo_closed}

                # If a LIVE F&O position is already closed on Angel One, mark it closed here with exact Angel One P&L
                for pid, pos in list(self.positions.items()):
                    if pos.get("is_live") and pos.get("legs", 1) == 1:
                        bsym = str(pos.get("buy_symbol", "")).upper()
                        if bsym not in nfo_open_syms and bsym in nfo_closed_map:
                            c = nfo_closed_map[bsym]
                            pos["status"] = "CLOSED"
                            pos["exit_price"] = float(c.get("exit_price") or pos["current_price"])
                            pos["current_price"] = pos["exit_price"]
                            pos["realized_pnl"] = float(c.get("realized_pnl") or 0.0)
                            pos["unrealized_pnl"] = 0.0
                            pos["exit_reason"] = "ANGEL_ONE_CLOSED"
                            pos["closed_at"] = datetime.utcnow().isoformat()
                            self.history.insert(0, dict(pos))
                            del self.positions[pid]

                open_list = list(self.positions.values())
                closed_list = list(self.history)

                # Ensure all Angel One NFO open trades are registered in self.positions so 1s SL/Target monitor tracks them
                existing_open_syms = {str(p.get("buy_symbol", "")).upper() for p in open_list}
                for o in nfo_open:
                    tsym = str(o.get("tradingsymbol", "")).upper()
                    if tsym not in existing_open_syms:
                        qty = int(o.get("quantity") or 65)
                        lot_sz = 30 if "BANKNIFTY" in tsym else 65
                        entry_px = float(o.get("entry_price") or 0.0)
                        curr_px = float(o.get("current_price") or entry_px)
                        sl_pts = round(max(2.5, min(entry_px * 0.10, 260.0 / max(1, qty))), 2)
                        tgt_pts = round(300.0 / max(1, qty), 2)
                        pid = o.get("id", f"LIVEFNO_{tsym}")
                        rec = {
                            "id": pid,
                            "symbol": tsym,
                            "underlying": "BANKNIFTY" if "BANKNIFTY" in tsym else "NIFTY",
                            "expiry": "",
                            "buy_symbol": tsym,
                            "sell_symbol": None,
                            "buy_token": str(o.get("token") or self._lookup_nfo_token(tsym)),
                            "sell_token": None,
                            "is_live": True,
                            "direction": o.get("direction", "BUY"),
                            "lots": max(1, qty // lot_sz),
                            "lot_size": lot_sz,
                            "quantity": qty,
                            "legs": 1,
                            "entry_price": entry_px,
                            "current_price": curr_px,
                            "stop_loss": round(max(1.0, entry_px - sl_pts), 2),
                            "target": round(entry_px + tgt_pts, 2),
                            "unrealized_pnl": float(o.get("unrealized_pnl") or 0.0),
                            "unrealized_pnl_pct": float(o.get("unrealized_pnl_pct") or 0.0),
                            "brokerage_cost": 0.0,
                            "status": "OPEN",
                            "segment": "FNO",
                            "strategy_name": "ANGEL_ONE_LIVE",
                            "exit_price": None,
                            "realized_pnl": None,
                            "exit_reason": None,
                            "opened_at": datetime.utcnow().isoformat(),
                            "closed_at": None,
                        }
                        self.positions[pid] = rec
                        open_list.append(rec)

                existing_closed_syms = {str(c.get("buy_symbol", "")).upper() for c in closed_list}
                for c in nfo_closed:
                    tsym = str(c.get("tradingsymbol", "")).upper()
                    if tsym not in existing_closed_syms:
                        qty = int(c.get("quantity") or 65)
                        lot_sz = 30 if "BANKNIFTY" in tsym else 65
                        closed_list.append({
                            "id": c.get("id", f"CLOSED_{tsym}"),
                            "symbol": tsym,
                            "underlying": "BANKNIFTY" if "BANKNIFTY" in tsym else "NIFTY",
                            "expiry": "",
                            "buy_symbol": tsym,
                            "sell_symbol": None,
                            "direction": c.get("direction", "BUY"),
                            "lots": max(1, qty // lot_sz),
                            "lot_size": lot_sz,
                            "quantity": qty,
                            "legs": 1,
                            "entry_price": float(c.get("entry_price") or 0.0),
                            "current_price": float(c.get("current_price") or 0.0),
                            "stop_loss": 0.0,
                            "target": 0.0,
                            "unrealized_pnl": 0.0,
                            "unrealized_pnl_pct": 0.0,
                            "brokerage_cost": 0.0,
                            "status": "CLOSED",
                            "segment": "FNO",
                            "strategy_name": "ANGEL_ONE_LIVE",
                            "exit_price": float(c.get("exit_price") or c.get("current_price") or 0.0),
                            "realized_pnl": float(c.get("realized_pnl") or 0.0),
                            "exit_reason": "ANGEL_ONE_CLOSED",
                            "opened_at": datetime.utcnow().isoformat(),
                            "closed_at": datetime.utcnow().isoformat(),
                        })

                if nfo_open or nfo_closed:
                    realized = round(sum(float(p.get("realized_pnl") or 0.0) for p in nfo_closed), 2)
                    unrealized = round(sum(float(p.get("unrealized_pnl") or 0.0) for p in nfo_open), 2)
                    wins = sum(1 for c in closed_list if float(c.get("realized_pnl") or 0.0) > 0)
                    losses = sum(1 for c in closed_list if float(c.get("realized_pnl") or 0.0) <= 0)
                    total = len(closed_list)
            except Exception:
                closed_list = list(self.history)
        else:
            closed_list = list(self.history)

        return {
            "open_positions": open_list,
            "closed_trades": closed_list,
            "today_realized_pnl": realized,
            "unrealized_pnl": unrealized,
            "total_m2m": round(realized + unrealized, 2),
            "total_trades": total,
            "winning_trades": wins,
            "losing_trades": losses,
            "win_rate": round((wins / total) * 100.0, 2) if total > 0 else 0.0,
            "max_loss_inr": self.max_loss_inr,
            "profit_target_inr": self.profit_target_inr,
            "max_capital_inr": self.max_capital_inr,
            "locked_for_day": self.locked_for_day,
            "lock_reason": self.lock_reason,
            "auto_trade_active": self.auto_trade_active,
            "last_auto_message": self.last_auto_message,
            "execution_mode": self._effective_execution_mode(),
            "day_risk": self.get_day_risk_status(),
        }

    def trigger_auto_trade(
        self,
        index_name: str = "NIFTY",
        max_loss_inr: Optional[float] = None,
        profit_target_inr: Optional[float] = None,
        max_capital_inr: Optional[float] = None,
        allow_risky_day: bool = False,
    ) -> Dict[str, Any]:
        if max_loss_inr and max_loss_inr > 0:
            self.max_loss_inr = float(max_loss_inr)
        if profit_target_inr and profit_target_inr > 0:
            self.profit_target_inr = float(profit_target_inr)
        if max_capital_inr is not None and max_capital_inr >= 0:
            self.max_capital_inr = float(max_capital_inr)

        self.monitor_positions()
        if self.locked_for_day:
            self.last_auto_message = self.lock_reason or "F&O trading locked for today."
            return {"status": "LOCKED", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        day_risk = self.get_day_risk_status(index_name)
        if day_risk["is_high_risk"] and not day_risk["approved_today"] and not allow_risky_day:
            self.last_auto_message = f"Approval required ({', '.join(day_risk['risk_tags'])}): {day_risk['reason']}"
            return {
                "status": "RISK_DAY_APPROVAL_REQUIRED",
                "message": self.last_auto_message,
                "executed_count": 0,
                "day_risk": day_risk,
                "summary": self.get_summary(),
            }

        if (time.time() - self._last_sl_exit_ts) < 900.0:
            mins_left = max(1, int((900.0 - (time.time() - self._last_sl_exit_ts)) // 60) + 1)
            self.last_auto_message = f"15-min post-SL cooldown active ({mins_left}m left) to avoid choppy re-entry."
            return {"status": "SL_COOLDOWN", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        total_today = len(self.positions) + len(self.history)
        if total_today >= self.max_trades_per_day:
            self.last_auto_message = f"Max {self.max_trades_per_day} F&O trades/day reached. Waiting for tomorrow."
            return {"status": "MAX_TRADES_REACHED", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        if (time.time() - self._last_live_order_attempt_ts) < 20.0:
            self.last_auto_message = "Cooldown active (20s) to prevent duplicate Angel One orders."
            return {"status": "COOLDOWN", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        # Scan BOTH NIFTY & BANKNIFTY and pick the highest-scoring actionable setup
        candidates_signals = []
        for idx in ("NIFTY", "BANKNIFTY"):
            try:
                sig = self.get_ai_spread_signal(idx)
                candidates_signals.append(sig)
            except Exception:
                pass

        actionable_signals = [s for s in candidates_signals if s.get("actionable")]
        actionable_signals.sort(key=lambda s: int(s.get("setup_score", 0)), reverse=True)

        if not actionable_signals:
            summary_txt = ", ".join(f"{s['index']}: {s['trend']} ({s['setup_score']}/100)" for s in candidates_signals)
            self.last_auto_message = f"No clean F&O setup right now ({summary_txt})."
            return {"status": "NO_SETUP", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        signal = actionable_signals[0]

        is_live_exec = self._effective_execution_mode() == "LIVE"
        available_cash = 0.0
        if is_live_exec:
            try:
                funds = angel_live_broker.get_funds()
                available_cash = float(funds.get("available_cash") or funds.get("net_balance") or 0.0)
            except Exception:
                available_cash = 0.0
        if self.max_capital_inr > 0:
            open_fno_cost = sum(float(p["entry_price"]) * int(p["quantity"]) for p in self.positions.values())
            fno_cap_remaining = max(0.0, self.max_capital_inr - open_fno_cost)
            available_cash = min(available_cash, fno_cap_remaining) if is_live_exec else fno_cap_remaining

        self._last_live_order_attempt_ts = time.time()

        # Angel One requires ~₹46k+ margin for 2-leg spread SELL leg; if Demat < ₹50k, auto-trade affordable 1-Leg Option Buy
        if is_live_exec and available_cash < 50000.0:
            chain = self.get_option_chain(signal["index"], signal["expiry"])
            lot_size = int(signal["lot_size"])
            opt_type = signal["buy_leg"]["option_type"]  # "CE" or "PE"
            max_premium = max(30.0, (available_cash * 0.80) / lot_size)

            # Pick closest strike to ATM whose 1-lot cost fits inside available Demat cash
            candidates = []
            for row in chain["rows"]:
                leg = row["ce"] if opt_type == "CE" else row["pe"]
                ltp = float(leg["ltp"])
                if 25.0 <= ltp <= max_premium:
                    candidates.append((abs(row["strike"] - chain["atm_strike"]), leg, row["strike"]))
            candidates.sort(key=lambda x: x[0])

            if not candidates:
                self.last_auto_message = f"No {signal['index']} {opt_type} option fits ₹{available_cash:,.0f} Demat cash (1 Lot={lot_size})."
                return {"status": "INSUFFICIENT_FUNDS", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

            _, chosen_leg, _ = candidates[0]
            entry_px = float(chosen_leg["ltp"])
            sl_pts = round(max(2.5, min(entry_px * 0.10, 260.0 / lot_size)), 2)
            # Normal setups (score < 95) book fast ₹300 scalp; 95%+ A+ setups hold for ₹500
            target_inr = 500.0 if int(signal.get("setup_score", 0)) >= 95 else 300.0
            tgt_pts = round(max(sl_pts * 1.1, target_inr / lot_size), 2)
            sl_px = round(max(1.0, entry_px - sl_pts), 2)
            tgt_px = round(entry_px + tgt_pts, 2)

            est_charges = calculate_fno_option_charges(entry_px, tgt_px, lot_size, legs=1)["total_charges"]
            net_target_profit = round(((tgt_px - entry_px) * lot_size) - est_charges, 2)
            if net_target_profit < 150.0:
                self.last_auto_message = f"Skipped {chosen_leg['symbol']}: Net target profit ₹{net_target_profit:.0f} (after ₹{est_charges:.0f} charges) is below ₹150 minimum."
                return {"status": "CHARGES_FILTERED", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

            pos = self.place_single_order(
                symbol=chosen_leg["symbol"],
                direction="BUY",
                entry_price=entry_px,
                stop_loss=sl_px,
                target=tgt_px,
                lots=1,
                lot_size=lot_size,
                source="AIAUTO",
            )
            self.last_auto_message = f"LIVE Option Buy: {pos['symbol']} (1 Lot={lot_size}) @ ₹{pos['entry_price']} | SL ₹{pos['stop_loss']} | Tgt ₹{pos['target']}"
            return {"status": "EXECUTED", "message": self.last_auto_message, "executed_count": 1, "position": pos, "summary": self.get_summary()}

        if float(signal.get("reward_inr") or 0.0) < 150.0:
            self.last_auto_message = f"Skipped {signal['title']}: Net target profit ₹{signal.get('reward_inr', 0):.0f} is below ₹150 minimum."
            return {"status": "CHARGES_FILTERED", "message": self.last_auto_message, "executed_count": 0, "summary": self.get_summary()}

        pos = self.place_spread_order(
            index_name=signal["index"],
            expiry=signal["expiry"],
            strategy_name=signal["strategy_name"],
            buy_symbol=signal["buy_leg"]["symbol"],
            sell_symbol=signal["sell_leg"]["symbol"],
            net_entry_premium=signal["net_entry_premium"],
            stop_loss_premium=signal["stop_loss_premium"],
            target_premium=signal["target_premium"],
            lots=1,
            lot_size=signal["lot_size"],
            source="AIAUTO",
        )
        self.last_auto_message = f"Entered {pos['symbol']} (1 Lot) @ ₹{pos['entry_price']} | SL ₹{pos['stop_loss']} | Tgt ₹{pos['target']}"
        return {"status": "EXECUTED", "message": self.last_auto_message, "executed_count": 1, "position": pos, "summary": self.get_summary()}


fno_engine = FnoEngine()
