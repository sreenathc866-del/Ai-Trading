from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
import pandas as pd

class BaseBroker(ABC):
    """
    Abstract Base Broker Adapter.
    Enforces standardized interfaces for market data and order management across all brokers:
    Angel One, Zerodha, Dhan, Groww, FYERS.
    """
    
    @abstractmethod
    def connect(self) -> bool:
        """Authenticate with the broker using credentials and TOTP."""
        pass

    @abstractmethod
    def is_connected(self) -> bool:
        """Verify active broker session status."""
        pass

    @abstractmethod
    def get_historical_data(
        self, 
        symbol: str, 
        token: str, 
        exchange: str, 
        interval: str, 
        from_date: str, 
        to_date: str
    ) -> pd.DataFrame:
        """
        Fetch historical OHLCV candle data.
        Returns standardized DataFrame with columns: ['timestamp', 'open', 'high', 'low', 'close', 'volume']
        """
        pass

    @abstractmethod
    def get_quote(self, symbol: str, token: str, exchange: str = "NSE") -> Dict[str, Any]:
        """Fetch current market snapshot/LTP quote for an instrument."""
        pass

    @abstractmethod
    def place_order(self, order_params: Dict[str, Any]) -> Dict[str, Any]:
        """Send an order to the exchange with validation."""
        pass

    @abstractmethod
    def cancel_order(self, order_id: str) -> bool:
        """Cancel an open order."""
        pass

    @abstractmethod
    def get_positions(self) -> List[Dict[str, Any]]:
        """Retrieve active open and closed trading positions."""
        pass
