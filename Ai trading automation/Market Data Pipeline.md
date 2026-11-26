# 📡 Market Data Pipeline

Real-time and historical data ingestion pipelines.

Connected Hub: [[System Architecture]] | [[AI Models & ML]]

---

## 📊 Data Providers & Sources

- **Historical Bars**: Yahoo Finance / Polygon.io / Binance Data API.
- **Live Stream**: WebSocket tick data feeds with reconnect backoff logic.
- **Storage**:
  - Parquet files for fast local historical backtesting.
  - Redis / SQLite for in-memory rolling orderbook state.

---
*Related Notes:* [[System Architecture]] | [[AI Models & ML]] | [[Broker & Execution Engine]]
