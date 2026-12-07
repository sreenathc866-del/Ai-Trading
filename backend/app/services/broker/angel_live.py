import logging
import threading
import time
import uuid
from typing import Dict, Any, List, Optional
from datetime import datetime, timedelta
import pandas as pd
import pyotp

from app.config import settings
from app.services.broker.base import BaseBroker
from app.services.broker.instruments import NSE_STOCKS_REGISTRY
from app.services.risk.engine import risk_engine
from app.schemas.broker import LiveOrderRequest, LiveOrderResponse
from app.db.firestore import record_live_order, record_audit_log

logger = logging.getLogger(__name__)

class AngelOneLiveBroker(BaseBroker):
    """
    Dedicated Angel One SmartAPI live execution module.
    Enforces SEBI order tagging, 2FA TOTP authentication, duplicate order prevention,
    and exchange-protective order routing.
    """

    def __init__(self):
        self.api_key = settings.get_angel_api_key()
        self.client_code = settings.get_angel_client_code()
        self.password = settings.get_angel_password()
        self.totp_secret = settings.get_angel_totp_secret()
        self.smart_api = None
        self.auth_token = None
        self.feed_token = None
        self.refresh_token = None
        self._connected = False
        self.last_login_time = None
        self.submitted_order_ids: Dict[str, Dict[str, Any]] = {}
        self._last_funds: Optional[Dict[str, Any]] = None
        self.live_targets: Dict[str, Dict[str, Any]] = {}
        self.active_max_loss: Optional[float] = None
        self.active_profit_target: Optional[float] = None
        self._pos_lock = threading.Lock()
        self._last_pos_ts: float = 0.0
        self._cached_raw_positions: List[Dict[str, Any]] = []
        self._exiting_symbols: Dict[str, float] = {}

    def connect(self) -> tuple[bool, str]:
        """
        Authenticates with Angel One SmartAPI using TOTP generation via pyotp.
        Returns: (success: bool, message: str)
        """
        self.api_key = self.api_key or settings.get_angel_api_key()
        self.client_code = self.client_code or settings.get_angel_client_code()
        self.password = self.password or settings.get_angel_password()
        self.totp_secret = self.totp_secret or settings.get_angel_totp_secret()

        if not (self.api_key and self.client_code and self.password and self.totp_secret):
            msg = "Angel One credentials missing. Please provide API Key, Client Code, MPIN and TOTP Secret."
            logger.warning(msg)
            self._connected = False
            return False, msg

        try:
            # Clean and validate TOTP secret key
            cleaned_totp_secret = self.totp_secret.replace(" ", "").upper()
            totp = pyotp.TOTP(cleaned_totp_secret).now()

            from SmartApi import SmartConnect
            self.smart_api = SmartConnect(api_key=self.api_key)

            login_data = self.smart_api.generateSession(
                self.client_code,
                self.password,
                totp
            )

            if login_data and login_data.get("status"):
                self.auth_token = login_data["data"]["jwtToken"]
                self.feed_token = self.smart_api.getfeedToken()
                self.refresh_token = login_data["data"]["refreshToken"]
                self._connected = True
                self.last_login_time = datetime.utcnow()
                logger.info(f"Angel One SmartAPI Live Session established for {self.client_code}")
                return True, "Connected to Angel One SmartAPI successfully."
            else:
                err_msg = login_data.get("message") or login_data.get("errorcode") or "Angel One authentication failed. Check Client ID, MPIN or TOTP."
                logger.error(f"Angel One Login Failed: {err_msg}")
                self._connected = False
                return False, err_msg

        except Exception as e:
            err_str = str(e)
            logger.error(f"Error connecting to Angel One: {err_str}")
            self._connected = False
            return False, f"Angel One Connection Error: {err_str}"

    def is_connected(self) -> bool:
        if not self._connected and (settings.get_angel_api_key() and settings.get_angel_client_code()):
            self.connect()
        return self._connected

    def get_funds(self) -> Dict[str, Any]:
        """
        Retrieves real account balance & margin limits from Angel One RMS.
        Attempts auto-reconnect if credentials exist but session expired.
        """
        if not self._connected and (settings.get_angel_api_key() and settings.get_angel_client_code()):
            self.connect()

        if self._connected and self.smart_api:
            try:
                res = self.smart_api.rmsLimit()
                if res and res.get("status") and res.get("data"):
                    d = res["data"]
                    net_bal = float(d.get("net", 0.0))
                    avail_cash = float(d.get("availablecash", net_bal))
                    collateral = float(d.get("collateral", 0.0))
                    m2m_unrealized = float(d.get("m2munrealized", 0.0))
                    m2m_realized = float(d.get("m2mrealized", 0.0))
                    utilised = float(d.get("utiliseddebits", 0.0))
                    self._last_funds = {
                        "is_live": True,
                        "client_code": self.client_code,
                        "available_cash": avail_cash,
                        "net_balance": net_bal,
                        "collateral": collateral,
                        "m2m_unrealized": m2m_unrealized,
                        "m2m_realized": m2m_realized,
                        "utilised_margin": utilised,
                        "source": "ANGEL_ONE_DEMAT",
                        "message": "Live funds synced with Angel One Demat account."
                    }
                    return self._last_funds
                else:
                    # Session token may have expired, force reconnect once
                    logger.warning("Angel One RMS query returned invalid status. Attempting re-authentication...")
                    self._connected = False
                    success, _ = self.connect()
                    if success and self.smart_api:
                        res2 = self.smart_api.rmsLimit()
                        if res2 and res2.get("status") and res2.get("data"):
                            d = res2["data"]
                            net_bal = float(d.get("net", 0.0))
                            avail_cash = float(d.get("availablecash", net_bal))
                            self._last_funds = {
                                "is_live": True,
                                "client_code": self.client_code,
                                "available_cash": avail_cash,
                                "net_balance": net_bal,
                                "collateral": float(d.get("collateral", 0.0)),
                                "m2m_unrealized": float(d.get("m2munrealized", 0.0)),
                                "m2m_realized": float(d.get("m2mrealized", 0.0)),
                                "utilised_margin": float(d.get("utiliseddebits", 0.0)),
                                "source": "ANGEL_ONE_DEMAT",
                                "message": "Live funds synced with Angel One Demat account."
                            }
                            return self._last_funds
            except Exception as e:
                logger.error(f"Error fetching Angel One RMS funds: {e}")
                self._connected = False
                try:
                    success, _ = self.connect()
                    if success and self.smart_api:
                        res2 = self.smart_api.rmsLimit()
                        if res2 and res2.get("status") and res2.get("data"):
                            d = res2["data"]
                            self._last_funds = {
                                "is_live": True,
                                "client_code": self.client_code,
                                "available_cash": float(d.get("availablecash", d.get("net", 0.0))),
                                "net_balance": float(d.get("net", 0.0)),
                                "collateral": float(d.get("collateral", 0.0)),
                                "m2m_unrealized": float(d.get("m2munrealized", 0.0)),
                                "m2m_realized": float(d.get("m2mrealized", 0.0)),
                                "utilised_margin": float(d.get("utiliseddebits", 0.0)),
                                "source": "ANGEL_ONE_DEMAT",
                                "message": "Live funds synced with Angel One Demat account."
                            }
                            return self._last_funds
                except Exception:
                    pass

        # If previous valid funds exists, maintain it to avoid flickering on transient broker network lags
        if self._last_funds and self._last_funds.get("is_live"):
            return self._last_funds

        # Fallback when Angel One is not connected (Zero fake demo accounts)
        return {
            "is_live": False,
            "client_code": self.client_code or "NOT_LINKED",
            "available_cash": 0.0,
            "net_balance": 0.0,
            "collateral": 0.0,
            "m2m_unrealized": 0.0,
            "m2m_realized": 0.0,
            "utilised_margin": 0.0,
            "source": "ANGEL_ONE",
            "message": "Angel One Demat account is not linked. Enter your credentials in Risk & Broker or the balance card to view your live Demat funds."
        }

    def get_historical_data(self, symbol: str, token: str, exchange: str = "NSE", interval: str = "FIFTEEN_MINUTE", from_date: Optional[str] = None, to_date: Optional[str] = None) -> pd.DataFrame:
        if self._connected and self.smart_api:
            try:
                historic_params = {
                    "exchange": exchange,
                    "symboltoken": token,
                    "interval": interval,
                    "fromdate": from_date or (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d 09:15"),
                    "todate": to_date or datetime.now().strftime("%Y-%m-%d 15:30")
                }
                response = self.smart_api.getCandleData(historic_params)
                if response and response.get("status") and response.get("data"):
                    df = pd.DataFrame(response["data"], columns=["timestamp", "open", "high", "low", "close", "volume"])
                    df["timestamp"] = pd.to_datetime(df["timestamp"])
                    return df
            except Exception as e:
                logger.error(f"Error querying historical data: {e}")
        return self._generate_simulated_candles(symbol, interval)

    def get_quote(self, symbol: str, token: str, exchange: str = "NSE") -> Dict[str, Any]:
        if self._connected and self.smart_api:
            try:
                response = self.smart_api.ltpData(exchange, symbol, token)
                if response and response.get("status") and response.get("data"):
                    d = response["data"]
                    return {
                        "symbol": symbol,
                        "token": token,
                        "ltp": float(d.get("ltp", 0)),
                        "open": float(d.get("open", 0)),
                        "high": float(d.get("high", 0)),
                        "low": float(d.get("low", 0)),
                        "close": float(d.get("close", 0)),
                        "source": "ANGEL_ONE_LIVE"
                    }
            except Exception as e:
                logger.error(f"Quote query error: {e}")

        base_prices = {
            "NIFTY 50": 24350.25,
            "BANKNIFTY": 52180.60,
            "RELIANCE": 2985.40,
            "TCS": 4125.10,
            "HDFCBANK": 1675.80,
            "INFY": 1820.20,
            "ICICIBANK": 1260.50,
            "SBIN": 845.20
        }
        price = base_prices.get(symbol.upper(), 1000.0)
        return {
            "symbol": symbol,
            "token": token,
            "ltp": price,
            "open": price * 0.995,
            "high": price * 1.012,
            "low": price * 0.991,
            "close": price * 0.998,
            "change": round(price * 0.005, 2),
            "percent_change": 0.50,
            "volume": 2450000,
            "source": "SIMULATED_DEV"
        }

    def place_order(self, req: LiveOrderRequest) -> LiveOrderResponse:
        """
        Executes order routing to Angel One SmartAPI with pre-trade risk verification,
        SEBI order tagging, and duplicate order prevention.
        """
        # Step 1: Pre-Trade Risk Verification (Stocks uses risk_engine; NFO uses fno_engine's independent limits)
        if req.exchange.upper() != "NFO":
            cb = risk_engine.check_circuit_breakers()
            if not cb.can_open_new_trade:
                reasons = "; ".join(cb.reasons)
                raise ValueError(f"Order rejected by Risk Engine: {reasons}")

        # Step 2: Prevent Duplicate Orders (Within 10 seconds for same symbol/side)
        for ord_info in self.submitted_order_ids.values():
            if (
                ord_info["symbol"] == req.symbol and
                ord_info["transaction_type"] == req.transaction_type and
                (datetime.utcnow() - ord_info["timestamp"]).total_seconds() < 10
            ):
                raise ValueError(f"Duplicate order rejected: An identical order for {req.symbol} was placed within the last 10s.")

        # Step 3: Format Order for Angel One API
        if not self._connected and (settings.get_angel_api_key() and settings.get_angel_client_code()):
            self.connect()

        if self._connected and self.smart_api:
            try:
                # Ensure valid symbol and token mapping for NSE Equity vs NFO Options/Futures
                clean_sym = req.symbol.upper().strip()
                exch_upper = req.exchange.upper().strip()
                if exch_upper == "NFO":
                    resolved_symbol = clean_sym
                    resolved_token = str(req.token or "")
                else:
                    base_sym = clean_sym[:-3] if clean_sym.endswith("-EQ") else clean_sym
                    meta = NSE_STOCKS_REGISTRY.get(base_sym)
                    resolved_symbol = req.symbol if req.symbol.endswith("-EQ") else (meta["symbol"] if meta else f"{base_sym}-EQ")
                    resolved_token = str(req.token) if (req.token and str(req.token) != "0") else (str(meta["token"]) if meta else "")

                if not resolved_token:
                    raise ValueError(f"Missing {exch_upper} symbol token for {req.symbol}.")

                raw_tag = (req.strategy_tag or "AIAUTO").replace("_", "")[:20]
                order_params = {
                    "variety": "NORMAL",
                    "tradingsymbol": resolved_symbol,
                    "symboltoken": resolved_token,
                    "transactiontype": req.transaction_type.upper(),
                    "exchange": req.exchange.upper(),
                    "ordertype": req.order_type.upper(),
                    "producttype": "INTRADAY" if req.product_type == "INTRADAY" else "DELIVERY",
                    "duration": "DAY",
                    "price": "0" if req.order_type.upper() == "MARKET" else str(round(req.price, 2)),
                    "squareoff": "0",
                    "stoploss": "0",
                    "quantity": str(req.quantity),
                    "ordertag": raw_tag
                }
                if req.trigger_price and req.trigger_price > 0:
                    order_params["triggerprice"] = str(round(req.trigger_price, 2))

                def _submit_to_broker(params: Dict[str, Any]):
                    if hasattr(self.smart_api, "placeOrderFullResponse"):
                        return self.smart_api.placeOrderFullResponse(params)
                    return self.smart_api.placeOrder(params)

                response = _submit_to_broker(order_params)

                # If session expired, re-authenticate once and retry (do NOT retry exchange cautionary rejections like AB4036)
                if isinstance(response, dict) and not response.get("status"):
                    err_code = str(response.get("errorcode") or response.get("errorCode") or "").upper()
                    err_msg_lower = str(response.get("message", "")).lower()
                    is_session_err = (
                        err_code in {"AG8001", "AG8002", "AB8050", "AB8051"}
                        or "invalid token" in err_msg_lower
                        or "token expired" in err_msg_lower
                        or "session expired" in err_msg_lower
                    )
                    if is_session_err:
                        logger.warning(f"Angel One session expired during order ({err_code}). Re-authenticating and retrying...")
                        self._connected = False
                        ok, _ = self.connect()
                        if ok and self.smart_api:
                            response = _submit_to_broker(order_params)

                broker_order_id = None
                if isinstance(response, str) and response.strip():
                    broker_order_id = response.strip()
                elif isinstance(response, dict) and response.get("status"):
                    data_obj = response.get("data") or {}
                    if isinstance(data_obj, dict):
                        broker_order_id = data_obj.get("orderid") or data_obj.get("uniqueorderid")
                    elif isinstance(data_obj, str) and data_obj.strip():
                        broker_order_id = data_obj.strip()

                if broker_order_id:
                    res = LiveOrderResponse(
                        order_id=str(broker_order_id),
                        broker="ANGEL_ONE",
                        status="SUBMITTED",
                        symbol=resolved_symbol,
                        quantity=req.quantity,
                        filled_quantity=0,
                        average_price=req.price,
                        message="Order placed successfully with Angel One exchange."
                    )
                    self.submitted_order_ids[str(broker_order_id)] = {
                        "symbol": resolved_symbol,
                        "transaction_type": req.transaction_type,
                        "timestamp": datetime.utcnow()
                    }
                    try:
                        record_live_order(res.model_dump(mode="json"))
                        record_audit_log("LIVE_ORDER_PLACED", {"order_id": str(broker_order_id), "symbol": resolved_symbol, "qty": req.quantity})
                    except Exception as e:
                        logger.debug(f"Firestore live order log skipped: {e}")
                    return res
                else:
                    if isinstance(response, dict):
                        err_detail = response.get("message") or response.get("errorcode") or str(response)
                    else:
                        err_detail = "Empty or rejected response from Angel One SmartAPI (check market hours / margin / credentials)."
                    raise ValueError(f"Angel One rejected order: {err_detail}")
            except ValueError:
                raise
            except Exception as e:
                logger.error(f"Live broker order placement failed: {e}")
                raise ValueError(f"Angel One API error: {str(e)}")

        # Live order requires active Angel One session - no fake demo executions
        logger.warning("Attempted live order without active Angel One session.")
        raise ValueError("Angel One broker session is not active. Please authenticate your Demat credentials before executing live orders.")

    def cancel_order(self, order_id: str) -> bool:
        if self._connected and self.smart_api:
            try:
                res = self.smart_api.cancelOrder(order_id, "NORMAL")
                return bool(res and res.get("status"))
            except Exception as e:
                logger.error(f"Failed to cancel order {order_id}: {e}")
                return False
        return True

    def get_order_status(self, order_id: str) -> Dict[str, Any]:
        """
        Queries Angel One orderBook to verify if an order was EXECUTED/COMPLETE or REJECTED by RMS,
        and returns the real exchange fill price.
        """
        if self._connected and self.smart_api:
            try:
                book = self.smart_api.orderBook()
                if isinstance(book, dict) and book.get("status") and book.get("data"):
                    for ord_row in book["data"]:
                        if str(ord_row.get("orderid", "")) == str(order_id):
                            raw_status = str(ord_row.get("orderstatus") or ord_row.get("status") or "").lower()
                            avg_price = float(ord_row.get("averageprice") or 0.0)
                            filled = int(float(ord_row.get("filledshares") or 0))
                            reason_text = str(ord_row.get("text") or "")
                            return {
                                "found": True,
                                "order_id": str(order_id),
                                "status": raw_status,
                                "is_rejected": raw_status in {"rejected", "cancelled", "canceled"},
                                "is_complete": raw_status in {"complete", "executed", "traded"},
                                "average_price": avg_price,
                                "filled_shares": filled,
                                "text": reason_text
                            }
            except Exception as e:
                logger.error(f"Failed to check Angel One orderBook for {order_id}: {e}")
        return {"found": False, "order_id": str(order_id), "status": "unknown", "is_rejected": False, "is_complete": False, "average_price": 0.0, "filled_shares": 0, "text": ""}

    def get_positions(self, force_refresh: bool = False) -> List[Dict[str, Any]]:
        if self._connected and self.smart_api:
            now_ts = time.time()
            if not force_refresh and (now_ts - self._last_pos_ts) < 2.5:
                return self._cached_raw_positions
            try:
                with self._pos_lock:
                    res = self.smart_api.position()
                    if isinstance(res, dict) and res.get("status"):
                        data = res.get("data") or []
                        self._cached_raw_positions = data if isinstance(data, list) else []
                        self._last_pos_ts = time.time()
                        return self._cached_raw_positions
            except Exception as e:
                logger.error(f"Failed to fetch broker positions: {e}")
        return self._cached_raw_positions if self._connected else []

    def register_live_target(self, symbol: str, direction: str, entry_price: float, stop_loss: float, target: float):
        clean = symbol.upper().replace("-EQ", "")
        self.live_targets[clean] = {
            "direction": direction.upper(),
            "entry_price": round(float(entry_price), 2),
            "stop_loss": round(float(stop_loss), 2),
            "target": round(float(target), 2),
            "updated_at": datetime.utcnow().isoformat()
        }

    def get_live_positions_structured(self, force_refresh: bool = False) -> Dict[str, Any]:
        """
        Parses Angel One real position() book into open positions, closed positions,
        and real realized/unrealized/total M2M P&L.
        """
        raw_positions = self.get_positions(force_refresh=force_refresh)
        open_list: List[Dict[str, Any]] = []
        closed_list: List[Dict[str, Any]] = []
        total_realized = 0.0
        total_unrealized = 0.0

        for p in raw_positions:
            try:
                tradingsym = str(p.get("tradingsymbol", "")).upper()
                base_sym = tradingsym[:-3] if tradingsym.endswith("-EQ") else tradingsym
                token = str(p.get("symboltoken", ""))
                exchange = str(p.get("exchange", "NSE")).upper()
                product_type = str(p.get("producttype", "INTRADAY")).upper()
                netqty = int(float(p.get("netqty") or 0))
                buyqty = int(float(p.get("buyqty") or 0))
                sellqty = int(float(p.get("sellqty") or 0))
                ltp = float(p.get("ltp") or 0.0)
                realised = float(p.get("realised") or 0.0)
                unrealised = float(p.get("unrealised") or 0.0)
                pnl_val = float(p.get("pnl") or (realised + unrealised))

                if netqty != 0:
                    direction = "BUY" if netqty > 0 else "SELL"
                    qty = abs(netqty)
                    avg_entry = float(
                        p.get("avgnetprice")
                        or (p.get("buyavgprice") if netqty > 0 else p.get("sellavgprice"))
                        or ltp
                        or 0.0
                    )
                    if avg_entry <= 0:
                        avg_entry = ltp
                    if ltp <= 0:
                        ltp = avg_entry

                    # Calculate accurate live unrealized P&L
                    if unrealised != 0.0:
                        pos_unrealized = unrealised
                    elif pnl_val != 0.0 and realised == 0.0:
                        pos_unrealized = pnl_val
                    else:
                        pos_unrealized = (ltp - avg_entry) * qty if direction == "BUY" else (avg_entry - ltp) * qty

                    # Look up AI SL/Target or apply realistic intraday default 0.45% SL / 0.90% Target (1:2 R:R)
                    tgt_info = self.live_targets.get(base_sym)
                    if tgt_info and tgt_info.get("direction") == direction:
                        sl_val = float(tgt_info["stop_loss"])
                        tgt_val = float(tgt_info["target"])
                    else:
                        sl_val = round(avg_entry * (0.9955 if direction == "BUY" else 1.0045), 2)
                        tgt_val = round(avg_entry * (1.0090 if direction == "BUY" else 0.9910), 2)
                        self.register_live_target(base_sym, direction, avg_entry, sl_val, tgt_val)

                    denom = avg_entry * qty if (avg_entry * qty) > 0 else 1.0
                    open_list.append({
                        "id": f"LIVE_{base_sym}_{product_type}",
                        "symbol": base_sym,
                        "tradingsymbol": tradingsym,
                        "token": token,
                        "exchange": exchange,
                        "product_type": product_type,
                        "direction": direction,
                        "quantity": qty,
                        "entry_price": round(avg_entry, 2),
                        "current_price": round(ltp, 2),
                        "stop_loss": round(sl_val, 2),
                        "target": round(tgt_val, 2),
                        "unrealized_pnl": round(pos_unrealized, 2),
                        "unrealized_pnl_pct": round((pos_unrealized / denom) * 100.0, 2),
                        "realized_pnl": round(realised, 2),
                        "status": "OPEN"
                    })
                    total_unrealized += pos_unrealized
                    total_realized += realised
                elif buyqty > 0 or sellqty > 0:
                    buy_avg = float(p.get("buyavgprice") or 0.0)
                    sell_avg = float(p.get("sellavgprice") or 0.0)
                    qty = max(buyqty, sellqty)
                    pos_realized = realised if realised != 0.0 else pnl_val
                    closed_list.append({
                        "id": f"CLOSED_{base_sym}_{product_type}",
                        "symbol": base_sym,
                        "tradingsymbol": tradingsym,
                        "direction": "BUY" if buyqty >= sellqty else "SELL",
                        "quantity": qty,
                        "entry_price": round(buy_avg or sell_avg or ltp, 2),
                        "current_price": round(ltp or sell_avg or buy_avg, 2),
                        "exit_price": round(sell_avg or buy_avg or ltp, 2),
                        "stop_loss": 0.0,
                        "target": 0.0,
                        "unrealized_pnl": 0.0,
                        "unrealized_pnl_pct": 0.0,
                        "realized_pnl": round(pos_realized, 2),
                        "status": "CLOSED",
                        "exit_reason": "ANGEL_ONE_CLOSED"
                    })
                    total_realized += pos_realized
            except Exception as parse_err:
                logger.error(f"Error parsing Angel One position row: {parse_err}")

        # Keep risk_engine open trades count synchronized with real broker positions
        risk_engine.open_trades_count = len(open_list)
        risk_engine.realized_pnl_today = round(total_realized, 2)

        return {
            "open_positions": open_list,
            "closed_positions": closed_list,
            "realized_pnl": round(total_realized, 2),
            "unrealized_pnl": round(total_unrealized, 2),
            "total_m2m": round(total_realized + total_unrealized, 2)
        }

    def square_off_position(
        self,
        symbol: str,
        direction: str,
        quantity: int,
        token: str = "",
        exchange: str = "NSE",
        product_type: str = "INTRADAY",
        reason: str = "MANUAL_EXIT"
    ) -> Dict[str, Any]:
        """
        Places a REAL reverse MARKET square-off order on Angel One to close an open live position.
        Bypasses entry circuit breakers so exits ALWAYS succeed.
        """
        if not (self._connected and self.smart_api):
            raise ValueError("Angel One session is not connected; cannot square off live position.")

        base_sym = symbol.upper().replace("-EQ", "")
        now_ts = time.time()
        last_exit = self._exiting_symbols.get(base_sym, 0.0)
        if (now_ts - last_exit) < 15.0:
            return {"status": "ALREADY_EXITING", "symbol": base_sym, "message": f"Square-off already in progress for {base_sym}."}

        meta = NSE_STOCKS_REGISTRY.get(base_sym)
        resolved_symbol = base_sym if exchange.upper() == "NFO" else (f"{base_sym}-EQ" if not symbol.upper().endswith("-EQ") else symbol.upper())
        resolved_token = str(token) if (token and str(token) != "0") else (str(meta["token"]) if meta else "")
        if not resolved_token:
            raise ValueError(f"Missing symbol token to square off {symbol}.")

        reverse_side = "SELL" if direction.upper() == "BUY" else "BUY"
        order_params = {
            "variety": "NORMAL",
            "tradingsymbol": resolved_symbol,
            "symboltoken": resolved_token,
            "transactiontype": reverse_side,
            "exchange": exchange.upper(),
            "ordertype": "MARKET",
            "producttype": product_type.upper() if product_type else "INTRADAY",
            "duration": "DAY",
            "price": "0",
            "squareoff": "0",
            "stoploss": "0",
            "quantity": str(abs(int(quantity))),
            "ordertag": "AIEXIT"
        }

        self._exiting_symbols[base_sym] = now_ts
        try:
            if hasattr(self.smart_api, "placeOrderFullResponse"):
                response = self.smart_api.placeOrderFullResponse(order_params)
            else:
                response = self.smart_api.placeOrder(order_params)

            order_id = None
            if isinstance(response, str) and response.strip():
                order_id = response.strip()
            elif isinstance(response, dict) and response.get("status"):
                data_obj = response.get("data") or {}
                order_id = data_obj.get("orderid") if isinstance(data_obj, dict) else str(data_obj)

            if order_id:
                logger.warning(f"LIVE SQUARE-OFF PLACED on Angel One: {reverse_side} {quantity} {resolved_symbol} (Order #{order_id}) Reason={reason}")
                self.live_targets.pop(base_sym, None)
                self._last_pos_ts = 0.0  # Force refresh on next query
                return {"status": "SQUARED_OFF", "order_id": str(order_id), "symbol": base_sym, "reason": reason}
            else:
                err_detail = response.get("message") if isinstance(response, dict) else str(response)
                raise ValueError(f"Angel One rejected square-off for {base_sym}: {err_detail}")
        except Exception:
            self._exiting_symbols.pop(base_sym, None)
            raise

    def square_off_all_positions(self, reason: str = "PANIC_EXIT_ALL") -> List[Dict[str, Any]]:
        """
        Exits ALL open live positions in Angel One at market price.
        """
        structured = self.get_live_positions_structured(force_refresh=True)
        results = []
        for pos in structured["open_positions"]:
            try:
                res = self.square_off_position(
                    symbol=pos["symbol"],
                    direction=pos["direction"],
                    quantity=pos["quantity"],
                    token=pos.get("token", ""),
                    exchange=pos.get("exchange", "NSE"),
                    product_type=pos.get("product_type", "INTRADAY"),
                    reason=reason
                )
                results.append(res)
            except Exception as e:
                logger.error(f"Failed to square off {pos['symbol']}: {e}")
                results.append({"status": "FAILED", "symbol": pos["symbol"], "error": str(e)})
        return results

    def monitor_and_manage_live_positions(self) -> Dict[str, Any]:
        """
        Monitors real Angel One positions on live LTP ticks:
        - Trails stop-loss into profit as positions advance
        - Places REAL reverse MARKET exit orders on Angel One if Stop-Loss or Target hits
        - Enforces real session daily loss limit (auto square-off all if breached)
        """
        structured = self.get_live_positions_structured(force_refresh=False)
        open_positions = structured["open_positions"]
        total_m2m = structured["total_m2m"]

        # 1a. Hard Real Session Daily Loss Limit protection
        if self.active_max_loss and self.active_max_loss > 0 and open_positions:
            if total_m2m <= -abs(self.active_max_loss):
                logger.warning(f"REAL DAILY LOSS LIMIT BREACHED (M2M ₹{total_m2m:.2f} <= -₹{self.active_max_loss:.2f}). Squaring off ALL Angel One positions!")
                self.square_off_all_positions(reason="DAILY_LOSS_LIMIT_BREACHED")
                return self.get_live_positions_structured(force_refresh=True)

        # 1b. Daily Profit Goal Lock: when real M2M hits target, book profits automatically so gains never turn into losses
        if self.active_profit_target and self.active_profit_target > 0 and open_positions:
            if total_m2m >= self.active_profit_target:
                logger.warning(f"REAL DAILY PROFIT GOAL REACHED (M2M +₹{total_m2m:.2f} >= +₹{self.active_profit_target:.2f}). Booking profits on ALL Angel One positions!")
                self.square_off_all_positions(reason="DAILY_PROFIT_TARGET_BOOKED")
                return self.get_live_positions_structured(force_refresh=True)

        # 2. Per-position Trailing Stop-Loss & Target Exit
        exited_any = False
        for pos in open_positions:
            if str(pos.get("exchange", "NSE")).upper() == "NFO":
                continue  # F&O positions are managed by fno_engine, never by equity 0.35% SL
            sym = pos["symbol"]
            ltp = pos["current_price"]
            sl = pos["stop_loss"]
            tgt = pos["target"]
            direction = pos["direction"]

            if ltp <= 0:
                continue

            # Tight 0.35% trailing stop-loss: locks profit fast so winners don't reverse back into losses
            if sl > 0:
                new_sl = risk_engine.calculate_trailing_stop(direction, pos["entry_price"], ltp, sl, trailing_step_pct=0.35)
                if new_sl != sl:
                    pos["stop_loss"] = new_sl
                    self.register_live_target(sym, direction, pos["entry_price"], new_sl, tgt)
                    sl = new_sl

            # Check Stop-Loss or Target Hit
            hit_reason = None
            if direction == "BUY":
                if sl > 0 and ltp <= sl:
                    hit_reason = "LIVE_STOP_LOSS_HIT"
                elif tgt > 0 and ltp >= tgt:
                    hit_reason = "LIVE_TARGET_HIT"
            else:  # SELL
                if sl > 0 and ltp >= sl:
                    hit_reason = "LIVE_STOP_LOSS_HIT"
                elif tgt > 0 and ltp <= tgt:
                    hit_reason = "LIVE_TARGET_HIT"

            if hit_reason:
                try:
                    self.square_off_position(
                        symbol=sym,
                        direction=direction,
                        quantity=pos["quantity"],
                        token=pos.get("token", ""),
                        exchange=pos.get("exchange", "NSE"),
                        product_type=pos.get("product_type", "INTRADAY"),
                        reason=hit_reason
                    )
                    exited_any = True
                except Exception as e:
                    logger.error(f"Auto square-off failed for {sym} ({hit_reason}): {e}")

        if exited_any:
            return self.get_live_positions_structured(force_refresh=True)
        return structured

    def _generate_simulated_candles(self, symbol: str, interval: str) -> pd.DataFrame:
        import numpy as np
        quote = self.get_quote(symbol, "0")
        base_price = quote["ltp"]
        num_bars = 100
        dates = pd.date_range(end=datetime.now(), periods=num_bars, freq="15min")
        np.random.seed(hash(symbol) % (2**32))
        returns = np.random.normal(0.0002, 0.004, num_bars)
        price_series = base_price * np.exp(np.cumsum(returns))

        records = []
        for i in range(num_bars):
            c = price_series[i]
            spread = c * 0.003
            o = c + np.random.uniform(-spread, spread)
            h = max(o, c) + abs(np.random.uniform(0, spread))
            l = min(o, c) - abs(np.random.uniform(0, spread))
            records.append({
                "timestamp": dates[i],
                "open": round(o, 2),
                "high": round(h, 2),
                "low": round(l, 2),
                "close": round(c, 2),
                "volume": int(np.random.uniform(20000, 150000))
            })
        return pd.DataFrame(records)

angel_live_broker = AngelOneLiveBroker()
