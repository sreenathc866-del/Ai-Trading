import logging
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
        # Step 1: Pre-Trade Risk Verification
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
                # Ensure valid NSE equity symbol and token mapping
                clean_sym = req.symbol.upper().strip()
                base_sym = clean_sym[:-3] if clean_sym.endswith("-EQ") else clean_sym
                meta = NSE_STOCKS_REGISTRY.get(base_sym)
                resolved_symbol = req.symbol if req.symbol.endswith("-EQ") else (meta["symbol"] if meta else f"{base_sym}-EQ")
                resolved_token = str(req.token) if (req.token and str(req.token) != "0") else (str(meta["token"]) if meta else "")

                if not resolved_token:
                    raise ValueError(f"Missing NSE symbol token for {req.symbol}.")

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

                # If session expired, re-authenticate once and retry
                if isinstance(response, dict) and not response.get("status"):
                    err_code = str(response.get("errorcode", "")).upper()
                    err_msg_lower = str(response.get("message", "")).lower()
                    if err_code in {"AG8001", "AG8002", "AB8050", "AB8051"} or "token" in err_msg_lower or "session" in err_msg_lower:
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

    def get_positions(self) -> List[Dict[str, Any]]:
        if self._connected and self.smart_api:
            try:
                res = self.smart_api.position()
                if res and res.get("status"):
                    return res.get("data", [])
            except Exception as e:
                logger.error(f"Failed to fetch broker positions: {e}")
        return []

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
