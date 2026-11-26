import numpy as np
import pandas as pd

class TechnicalIndicators:
    """
    Computes numerical indicators directly on OHLCV pandas DataFrames
    with zero external C-dependencies, ensuring high performance and portability.
    """

    @staticmethod
    def calculate_ema(series: pd.Series, period: int) -> pd.Series:
        """Exponential Moving Average."""
        return series.ewm(span=period, adjust=False).mean()

    @staticmethod
    def calculate_rsi(series: pd.Series, period: int = 14) -> pd.Series:
        """Relative Strength Index (RSI)."""
        delta = series.diff()
        gain = (delta.where(delta > 0, 0)).rolling(window=period).mean()
        loss = (-delta.where(delta < 0, 0)).rolling(window=period).mean()

        rs = gain / (loss + 1e-9)
        rsi = 100 - (100 / (1 + rs))
        return rsi.fillna(50.0)

    @staticmethod
    def calculate_macd(series: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9):
        """Moving Average Convergence Divergence."""
        ema_fast = TechnicalIndicators.calculate_ema(series, fast)
        ema_slow = TechnicalIndicators.calculate_ema(series, slow)
        macd_line = ema_fast - ema_slow
        signal_line = TechnicalIndicators.calculate_ema(macd_line, signal)
        histogram = macd_line - signal_line
        return macd_line, signal_line, histogram

    @staticmethod
    def calculate_atr(df: pd.DataFrame, period: int = 14) -> pd.Series:
        """Average True Range (ATR)."""
        high_low = df['high'] - df['low']
        high_close = (df['high'] - df['close'].shift()).abs()
        low_close = (df['low'] - df['close'].shift()).abs()

        tr = pd.concat([high_low, high_close, low_close], axis=1).max(axis=1)
        atr = tr.rolling(window=period).mean()
        return atr.bfill()

    @staticmethod
    def calculate_bollinger_bands(series: pd.Series, period: int = 20, std_dev: float = 2.0):
        """Bollinger Bands (Upper, Middle, Lower, Bandwidth)."""
        middle_band = series.rolling(window=period).mean()
        std = series.rolling(window=period).std()
        upper_band = middle_band + (std_dev * std)
        lower_band = middle_band - (std_dev * std)
        bandwidth = (upper_band - lower_band) / (middle_band + 1e-9)
        return upper_band, middle_band, lower_band, bandwidth

    @staticmethod
    def calculate_vwap(df: pd.DataFrame) -> pd.Series:
        """Volume Weighted Average Price."""
        typical_price = (df['high'] + df['low'] + df['close']) / 3
        cum_vol_price = (typical_price * df['volume']).cumsum()
        cum_volume = df['volume'].cumsum()
        return cum_vol_price / (cum_volume + 1e-9)

    @classmethod
    def apply_all_indicators(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Enriches OHLCV DataFrame with complete technical feature suite."""
        data = df.copy()
        data['ema_9'] = cls.calculate_ema(data['close'], 9)
        data['ema_20'] = cls.calculate_ema(data['close'], 20)
        data['ema_50'] = cls.calculate_ema(data['close'], 50)
        data['ema_200'] = cls.calculate_ema(data['close'], 200)

        data['rsi'] = cls.calculate_rsi(data['close'], 14)
        macd, signal, hist = cls.calculate_macd(data['close'])
        data['macd'] = macd
        data['macd_signal'] = signal
        data['macd_hist'] = hist

        data['atr'] = cls.calculate_atr(data, 14)
        bb_upper, bb_mid, bb_lower, bb_width = cls.calculate_bollinger_bands(data['close'])
        data['bb_upper'] = bb_upper
        data['bb_middle'] = bb_mid
        data['bb_lower'] = bb_lower
        data['bb_width'] = bb_width

        data['vwap'] = cls.calculate_vwap(data)
        data['vol_sma_20'] = data['volume'].rolling(20).mean().bfill()
        return data
