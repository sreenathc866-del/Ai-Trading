# ⚡ Broker & Execution Engine

Translates generated trade signals into executed exchange orders with minimum slippage.

Connected Hub: [[System Architecture]] | [[Trading Strategies]] | [[Risk Management]]

---

## 🔌 Supported Broker Interfaces
- **Crypto**: Binance / Bybit (ccxt library).
- **Equities & Forex**: Interactive Brokers (ib_insync) / Alpaca.

## ⚙️ Order Types & Execution Logic
- Smart Limit Orders (Post-Only to collect maker rebates).
- Fallback Marketable Limit with slippage caps.
- Strict integration with [[Circuit Breakers & Safety]].

---
*Related Notes:* [[Circuit Breakers & Safety]] | [[Risk Management]] | [[Tech Stack & Deployment]]
