# 🧠 AI Models & Machine Learning

Architecture for feature engineering, training, inference, and model validation.

Connected Hub: [[AI Trading Automation Hub]] | [[Trading Strategies]]

---

## 🛠️ Machine Learning Stack

### 1. Feature Engineering
- Technical Indicators: RSI, MACD, ATR, Bollinger Band Width, OBV.
- Microstructure Features: Bid-Ask Spread, Order Book Imbalance (OBI), Volume Weighted Average Price (VWAP).
- Ingestion pipeline: [[Market Data Pipeline]].

### 2. Model Zoo
- **XGBoost / LightGBM**: Tabular classification for next-bar direction probability ($P(\text{Up}) > 0.60$).
- **LSTM / Temporal Fusion Transformer (TFT)**: Multi-horizon volatility and price path forecasting.
- **LLM Agent Analysis**: Contextual market regime classification (Trending, Choppy, High-Volatility).

### 3. Model Evaluation & Backtesting
- Strict Walk-Forward validation (avoid look-ahead bias).
- Metric targets:
  - Sharpe Ratio > 1.8
  - Maximum Drawdown < 12% (guarded by [[Risk Management]])
  - Profit Factor > 1.6

---
*Related Notes:* [[System Architecture]] | [[Trading Strategies]] | [[Market Data Pipeline]] | [[Trading Logs & Experiments]]
