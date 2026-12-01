import logging
import threading
import time
from typing import Dict, Any, List, Optional
from datetime import datetime, timedelta
import pandas as pd
import pyotp

from app.config import settings
from app.services.broker.base import BaseBroker
from app.services.broker.instruments import NSE_STOCKS_REGISTRY

logger = logging.getLogger(__name__)

class AngelOneBroker(BaseBroker):
    """
    Angel One SmartAPI adapter implementing BaseBroker.
    Handles TOTP-based authentication, rate-limited historical candle data retrieval,
    live quotes with TTL caching, and robust error recovery.
    """

    def __init__(self):
        self.api_key = settings.ANGEL_API_KEY
        self.client_code = settings.ANGEL_CLIENT_CODE
        self.password = settings.ANGEL_PASSWORD
        self.totp_secret = settings.ANGEL_TOTP_SECRET
        self.smart_api = None
        self.auth_token = None
        self.feed_token = None
        self.refresh_token = None
        self._connected = False
        self._candle_lock = threading.Lock()
        self._last_candle_ts = 0.0
        self._candle_cache: Dict[str, tuple[float, pd.DataFrame]] = {}
        self._quote_lock = threading.Lock()
        self._last_quote_ts = 0.0
        self._quote_cache: Dict[str, tuple[float, Dict[str, Any]]] = {}

    def connect(self) -> bool:
        """
        Generates dynamic TOTP and logs into Angel One SmartAPI.
        Gracefully handles missing credentials during development/mock mode.
        """
        if not (self.api_key and self.client_code and self.password and self.totp_secret):
            logger.warning(
                "Angel One credentials unconfigured in .env. Initializing in simulated data mode."
            )
            self._connected = False
            return False

        try:
            from SmartApi import SmartConnect
            self.smart_api = SmartConnect(api_key=self.api_key)
            
            totp = pyotp.TOTP(self.totp_secret).now()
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
                logger.info(f"Angel One SmartAPI logged in successfully for client {self.client_code}")
                return True
            else:
                logger.error(f"Angel One Login Failed: {login_data.get('message', 'Unknown error')}")
                self._connected = False
                return False

        except Exception as e:
            logger.error(f"Exception during Angel One connection: {e}")
            self._connected = False
            return False

    def is_connected(self) -> bool:
        return self._connected

    def get_historical_data(
        self, 
        symbol: str, 
        token: str, 
        exchange: str = "NSE", 
        interval: str = "FIFTEEN_MINUTE", 
        from_date: Optional[str] = None, 
        to_date: Optional[str] = None
    ) -> pd.DataFrame:
        """
        Fetches rate-limited historical candles from Angel One (max ~2.3 req/sec)
        with a 45s cache, tagging df.attrs['is_live'] accurately.
        """
        sym_upper = symbol.upper()
        meta = NSE_STOCKS_REGISTRY.get(sym_upper)
        resolved_token = str(token) if (token and str(token) != "0") else (str(meta["token"]) if meta else "")
        resolved_exchange = exchange or (meta["exchange"] if meta else "NSE")

        cache_key = f"{sym_upper}:{interval}"
        now_ts = time.time()
        cached = self._candle_cache.get(cache_key)
        if cached and (now_ts - cached[0]) < 45.0:
            df_copy = cached[1].copy()
            df_copy.attrs["is_live"] = True
            return df_copy

        active_api = self.smart_api if (self._connected and self.smart_api) else None
        if not active_api:
            try:
                from app.services.broker.angel_live import angel_live_broker
                if angel_live_broker.is_connected() and angel_live_broker.smart_api:
                    active_api = angel_live_broker.smart_api
                    self.smart_api = active_api
                    self._connected = True
            except Exception:
                pass

        if active_api and resolved_token:
            historic_params = {
                "exchange": resolved_exchange,
                "symboltoken": resolved_token,
                "interval": interval,
                "fromdate": from_date or (datetime.now() - timedelta(days=7)).strftime("%Y-%m-%d 09:15"),
                "todate": to_date or datetime.now().strftime("%Y-%m-%d 15:30")
            }
            for attempt in range(2):
                try:
                    with self._candle_lock:
                        elapsed = time.time() - self._last_candle_ts
                        if elapsed < 0.42:
                            time.sleep(0.42 - elapsed)
                        response = active_api.getCandleData(historic_params)
                        self._last_candle_ts = time.time()

                    if isinstance(response, dict) and response.get("status") and response.get("data"):
                        df = pd.DataFrame(
                            response["data"],
                            columns=["timestamp", "open", "high", "low", "close", "volume"]
                        )
                        df["timestamp"] = pd.to_datetime(df["timestamp"])
                        for col in ["open", "high", "low", "close", "volume"]:
                            df[col] = pd.to_numeric(df[col], errors="coerce")
                        df = df.dropna(subset=["close"])
                        if len(df) >= 20:
                            df.attrs["is_live"] = True
                            self._candle_cache[cache_key] = (time.time(), df.copy())
                            return df
                    else:
                        msg = response.get("message") if isinstance(response, dict) else str(response)
                        logger.warning(f"Angel One candle query empty for {symbol}: {msg}")
                        if attempt == 0 and "rate" in str(msg).lower():
                            time.sleep(0.7)
                            continue
                        break
                except Exception as e:
                    err_s = str(e)
                    logger.error(f"Error fetching historical data from Angel One for {symbol}: {err_s}")
                    if attempt == 0 and "rate" in err_s.lower():
                        time.sleep(0.7)
                        continue
                    break

        # Fallback realistic simulator for offline/chart preview ONLY (never used for live orders)
        df_sim = self._generate_simulated_candles(symbol, interval)
        df_sim.attrs["is_live"] = False
        return df_sim

    def get_quote(self, symbol: str, token: str, exchange: str = "NSE") -> Dict[str, Any]:
        """
        Fetches LTP quote from Angel One SmartAPI with 3s TTL cache and proper NSE token lookup.
        """
        sym_upper = symbol.upper()
        sym_clean = sym_upper.replace(" ", "")
        meta = NSE_STOCKS_REGISTRY.get(sym_upper)

        trading_symbol = symbol
        resolved_exchange = exchange or (meta["exchange"] if meta else "NSE")
        resolved_token = str(token) if (token and str(token) != "0") else (str(meta["token"]) if meta else "")

        if sym_clean in ["NIFTY50", "NIFTY"]:
            trading_symbol = "Nifty 50"
            resolved_exchange = "NSE"
            resolved_token = "99926000"
        elif sym_clean in ["BANKNIFTY", "NIFTYBANK"]:
            trading_symbol = "Nifty Bank"
            resolved_exchange = "NSE"
            resolved_token = "99926009"
        elif meta:
            trading_symbol = meta["symbol"]
            resolved_token = str(meta["token"])
            resolved_exchange = meta["exchange"]

        cache_key = f"Q:{sym_upper}"
        cached_q = self._quote_cache.get(cache_key)
        if cached_q and (time.time() - cached_q[0]) < 3.0:
            return cached_q[1]

        active_api = self.smart_api if (self._connected and self.smart_api) else None
        if not active_api:
            try:
                from app.services.broker.angel_live import angel_live_broker
                if angel_live_broker.is_connected() and angel_live_broker.smart_api:
                    active_api = angel_live_broker.smart_api
                    self.smart_api = active_api
                    self._connected = True
            except Exception:
                pass

        if active_api and resolved_token and resolved_token != "0":
            try:
                with self._quote_lock:
                    elapsed = time.time() - self._last_quote_ts
                    if elapsed < 0.15:
                        time.sleep(0.15 - elapsed)
                    response = active_api.ltpData(resolved_exchange, trading_symbol, resolved_token)
                    self._last_quote_ts = time.time()

                if isinstance(response, dict) and response.get("status") and response.get("data"):
                    data = response["data"]
                    live_ltp = float(data.get("ltp", 0))
                    if live_ltp > 0:
                        close_val = float(data.get("close", 0))
                        open_val = float(data.get("open", 0))
                        high_val = float(data.get("high", 0))
                        low_val = float(data.get("low", 0))
                        chg = round(live_ltp - close_val, 2) if close_val > 0 else 0.0
                        chg_pct = round((chg / close_val) * 100, 2) if close_val > 0 else 0.0
                        res_q = {
                            "symbol": symbol,
                            "token": resolved_token,
                            "ltp": live_ltp,
                            "open": open_val,
                            "high": high_val,
                            "low": low_val,
                            "close": close_val,
                            "change": chg,
                            "percent_change": chg_pct,
                            "source": "ANGEL_ONE"
                        }
                        self._quote_cache[cache_key] = (time.time(), res_q)
                        return res_q
            except Exception as e:
                logger.error(f"Error getting quote from Angel One for {symbol}: {e}")

        # Calibrated real-time market baseline profiles
        stock_profiles = {
            "NIFTY 50": {"ltp": 25875.15, "open": 25607.20, "high": 25890.00, "low": 25600.00, "close": 25607.20, "volume": 18500000},
            "BANKNIFTY": {"ltp": 53680.00, "open": 53200.00, "high": 53780.00, "low": 53150.00, "close": 53210.00, "volume": 9800000},
            "RELIANCE": {"ltp": 1285.65, "open": 1270.00, "high": 1290.00, "low": 1268.50, "close": 1271.45, "volume": 5420000},
            "TCS": {"ltp": 4142.30, "open": 4170.00, "high": 4185.00, "low": 4130.00, "close": 4167.10, "volume": 1120000},
            "HDFCBANK": {"ltp": 1748.90, "open": 1738.00, "high": 1755.00, "low": 1732.00, "close": 1736.50, "volume": 8450000},
            "INFY": {"ltp": 1885.40, "open": 1870.00, "high": 1892.00, "low": 1865.00, "close": 1876.50, "volume": 3210000},
            "ICICIBANK": {"ltp": 1288.75, "open": 1294.00, "high": 1298.50, "low": 1284.00, "close": 1292.25, "volume": 4320000},
            "SBIN": {"ltp": 824.60, "open": 820.00, "high": 829.00, "low": 818.50, "close": 819.30, "volume": 9150000},
            "BHARTIARTL": {"ltp": 1625.30, "open": 1610.00, "high": 1632.00, "low": 1605.00, "close": 1606.90, "volume": 2780000},
            "ITC": {"ltp": 478.25, "open": 480.50, "high": 482.00, "low": 476.50, "close": 480.10, "volume": 6430000},
            "LT": {"ltp": 3680.00, "open": 3710.00, "high": 3725.00, "low": 3665.00, "close": 3702.50, "volume": 1450000},
            "TATAMOTORS": {"ltp": 812.40, "open": 820.00, "high": 822.50, "low": 808.00, "close": 818.60, "volume": 7890000},
            "KOTAKBANK": {"ltp": 1765.80, "open": 1758.00, "high": 1772.00, "low": 1752.00, "close": 1758.60, "volume": 2150000},
            "AXISBANK": {"ltp": 1172.50, "open": 1180.00, "high": 1184.00, "low": 1168.00, "close": 1177.30, "volume": 3650000}
        }
        meta = stock_profiles.get(symbol.upper(), {"ltp": 1000.0, "open": 995.0, "high": 1010.0, "low": 990.0, "close": 998.0, "volume": 2000000})

        # Subtle live tick oscillation simulating continuous market updates
        import time, math
        t = time.time()
        jitter = 0.0003 * math.sin(t * 1.8 + (hash(symbol) % 37))
        ltp = round(meta["ltp"] * (1.0 + jitter), 2)
        close_p = meta["close"]
        change = round(ltp - close_p, 2)
        pct_change = round((change / close_p * 100), 2) if close_p else 0.0

        return {
            "symbol": symbol,
            "token": token,
            "ltp": ltp,
            "open": meta["open"],
            "high": meta["high"],
            "low": meta["low"],
            "close": close_p,
            "change": change,
            "percent_change": pct_change,
            "volume": meta["volume"],
            "source": "SIMULATED_DEV"
        }

    def place_order(self, order_params: Dict[str, Any]) -> Dict[str, Any]:
        """Placeholder for Phase 8 broker order placement."""
        raise NotImplementedError("Live order placement is unlocked in Phase 8.")

    def cancel_order(self, order_id: str) -> bool:
        raise NotImplementedError("Order cancellation is unlocked in Phase 8.")

    def get_positions(self) -> List[Dict[str, Any]]:
        return []

    def _generate_simulated_candles(self, symbol: str, interval: str) -> pd.DataFrame:
        """Generates realistic OHLCV historical bars for strategy testing without live market feeds."""
        import numpy as np
        meta = NSE_STOCKS_REGISTRY.get(symbol.upper())
        tok = str(meta["token"]) if meta else "0"
        quote = self.get_quote(symbol, tok)
        base_price = quote["ltp"]

        # Map interval string to pandas frequency and bar count
        freq_map = {
            "ONE_MINUTE": ("1min", 120),
            "THREE_MINUTE": ("3min", 100),
            "FIVE_MINUTE": ("5min", 100),
            "TEN_MINUTE": ("10min", 100),
            "FIFTEEN_MINUTE": ("15min", 100),
            "THIRTY_MINUTE": ("30min", 80),
            "ONE_HOUR": ("1h", 70),
            "ONE_DAY": ("1D", 60)
        }
        freq, num_bars = freq_map.get(interval.upper(), ("15min", 100))
        dates = pd.date_range(end=datetime.now(), periods=num_bars, freq=freq)

        # Unique seed per symbol and timeframe so charts differ accurately
        seed_val = (hash(symbol) + hash(interval)) % (2**32)
        np.random.seed(seed_val)
        returns = np.random.normal(0.0001, 0.0035, num_bars)
        price_series = base_price * np.exp(np.cumsum(returns))

        records = []
        for i in range(num_bars):
            c = price_series[i]
            spread = c * 0.0025
            o = c + np.random.uniform(-spread, spread)
            h = max(o, c) + abs(np.random.uniform(0, spread))
            l = min(o, c) - abs(np.random.uniform(0, spread))
            v = int(np.random.uniform(15000, 180000))
            records.append({
                "timestamp": dates[i],
                "open": round(o, 2),
                "high": round(h, 2),
                "low": round(l, 2),
                "close": round(c, 2),
                "volume": v
            })

        return pd.DataFrame(records)

angel_broker = AngelOneBroker()
