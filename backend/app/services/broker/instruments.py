"""
Token map and registry for major Indian NSE Equities and Indices.
Provides token mapping for Angel One SmartAPI and ticker tracking.
"""

NSE_STOCKS_REGISTRY = {
    # Indices
    "NIFTY 50": {"token": "99926000", "symbol": "NIFTY 50", "exchange": "NSE", "lot_size": 25, "is_index": True},
    "BANKNIFTY": {"token": "99926009", "symbol": "BANKNIFTY", "exchange": "NSE", "lot_size": 15, "is_index": True},
    
    # Heavyweight Equities
    "RELIANCE": {"token": "2885", "symbol": "RELIANCE-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "TCS": {"token": "11536", "symbol": "TCS-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "HDFCBANK": {"token": "1333", "symbol": "HDFCBANK-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "INFY": {"token": "1594", "symbol": "INFY-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "ICICIBANK": {"token": "4963", "symbol": "ICICIBANK-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "SBIN": {"token": "3045", "symbol": "SBIN-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "BHARTIARTL": {"token": "10604", "symbol": "BHARTIARTL-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "ITC": {"token": "1660", "symbol": "ITC-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "LT": {"token": "11483", "symbol": "LT-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "TATAMOTORS": {"token": "3456", "symbol": "TATAMOTORS-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "KOTAKBANK": {"token": "1922", "symbol": "KOTAKBANK-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
    "AXISBANK": {"token": "5900", "symbol": "AXISBANK-EQ", "exchange": "NSE", "lot_size": 1, "is_index": False},
}

def get_symbol_meta(symbol: str):
    return NSE_STOCKS_REGISTRY.get(symbol.upper())
