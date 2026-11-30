import logging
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
    Handles TOTP-based authentication, historical candle data retrieval,
    quotes, and robust error recovery.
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
        Fetches historical candles from Angel One or generates realistic historical sequence
        for backtesting/development when API credentials are unset.
        """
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
                    df = pd.DataFrame(
                        response["data"], 
                        columns=["timestamp", "open", "high", "low", "close", "volume"]
                    )
                    df["timestamp"] = pd.to_datetime(df["timestamp"])
                    return df
                else:
                    logger.warning(f"Angel One candle query returned empty: {response.get('message')}")
            except Exception as e:
                logger.error(f"Error fetching historical data from Angel One: {e}")

        # Fallback realistic simulator for development / offline testing
        return self._generate_simulated_candles(symbol, interval)

    def get_quote(self, symbol: str, token: str, exchange: str = "NSE") -> Dict[str, Any]:
        """
        Fetches LTP quote. If live broker not connected, returns realistic base price.
        """
        if self._connected and self.smart_api:
            try:
                response = self.smart_api.ltpData(exchange, symbol, token)
                if response and response.get("status") and response.get("data"):
                    data = response["data"]
                    return {
                        "symbol": symbol,
                        "token": token,
                        "ltp": float(data.get("ltp", 0)),
                        "open": float(data.get("open", 0)),
                        "high": float(data.get("high", 0)),
                        "low": float(data.get("low", 0)),
                        "close": float(data.get("close", 0)),
                        "source": "ANGEL_ONE"
                    }
            except Exception as e:
                logger.error(f"Error getting quote from Angel One: {e}")

        # Authentic realistic NSE equity quotes & indices
        stock_profiles = {
            "NIFTY 50": {"ltp": 24180.80, "open": 24220.00, "high": 24265.50, "low": 24115.00, "close": 24226.00, "volume": 14500000},
            "BANKNIFTY": {"ltp": 51890.40, "open": 51760.00, "high": 52040.00, "low": 51680.00, "close": 51754.80, "volume": 8900000},
            "RELIANCE": {"ltp": 1274.50, "open": 1262.00, "high": 1281.00, "low": 1258.50, "close": 1260.30, "volume": 5420000},
            "TCS": {"ltp": 4142.30, "open": 4170.00, "high": 4185.00, "low": 4130.00, "close": 4167.10, "volume": 1120000},
            "HDFCBANK": {"ltp": 1748.90, "open": 1738.00, "high": 1755.00, "low": 1732.00, "close": 1736.50, "volume": 8450000},
            "INFY": {"ltp": 1865.40, "open": 1855.00, "high": 1874.00, "low": 1850.00, "close": 1856.50, "volume": 3210000},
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
        ltp = meta["ltp"]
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
        quote = self.get_quote(symbol, "0")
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
