# 🛡️ Risk Management

Risk management is the single most critical component of automated trading. Capital preservation precedes profitability.

Connected Hub: [[AI Trading Automation Hub]] | [[Circuit Breakers & Safety]]

---

## 📏 Golden Risk Rules

1. **Max Risk Per Trade**: Never risk more than **1.0%** of total portfolio equity on any single trade.
2. **Position Sizing Formula**:
   $$\text{Position Size} = \frac{\text{Account Capital} \times \text{Risk \%}}{|\text{Entry Price} - \text{Stop Loss Price}|}$$
3. **Daily Loss Limit**: If drawdown hits **3.0%** in a single trading day, trigger [[Circuit Breakers & Safety]].
4. **Max Open Exposure**: No more than 3 simultaneous correlated positions.
5. **Reward to Risk Ratio (RRR)**: Minimum planned RRR of 1:1.8 before entering any trade from [[Trading Strategies]].

---
*Related Notes:* [[AI Trading Automation Hub]] | [[Circuit Breakers & Safety]] | [[Broker & Execution Engine]] | [[Trading Logs & Experiments]]
