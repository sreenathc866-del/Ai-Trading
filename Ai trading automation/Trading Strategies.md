# 📈 Trading Strategies

This note catalogs all automated trading strategies tested, backtested, and deployed.

Connected Hub: [[AI Trading Automation Hub]] | [[System Architecture]]

---

## 🎯 Active & Proposed Strategies

### 1. Trend & Momentum Following
- **Logic**: Identify sustained trends using EMA crossovers, SuperTrend, and volume confirmation.
- **AI Enhancement**: Filter false breakouts using [[AI Models & ML]].
- **Risk Profile**: Moderate win rate (40-45%), high Reward-to-Risk ratio (1:2.5+).
- **Rules & Sizing**: Refer to [[Risk Management]].

### 2. Statistical Arbitrage & Mean Reversion
- **Logic**: Trade deviations of cointegrated asset pairs back to historical mean.
- **Indicators**: Z-Score, Bollinger Bands, Half-life of mean reversion.
- **Risk**: Prone to structural breaks; requires [[Circuit Breakers & Safety]].

### 3. Sentiment & News Momentum
- **Logic**: Scan financial headlines, social sentiment, and SEC filings with LLMs.
- **Execution**: Fast trade triggers via [[Broker & Execution Engine]].

### 4. Reinforcement Learning (PPO / DQN)
- **Logic**: Direct policy network outputting trade actions (Buy / Sell / Hold) trained on historical environments.
- **Details**: Managed under [[AI Models & ML]].

---
*Related Notes:* [[AI Models & ML]] | [[Risk Management]] | [[Trading Logs & Experiments]]
