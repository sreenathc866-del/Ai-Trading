# 🚨 Circuit Breakers & Safety

Fail-safes designed to protect capital against flash crashes, API disconnects, and algorithmic anomalies.

Connected Hub: [[Risk Management]] | [[Broker & Execution Engine]]

---

## 🛑 Automated Emergency Rules

| Trigger Condition | Action Taken | Escalation |
| :--- | :--- | :--- |
| Daily portfolio loss $\ge$ 3% | Cancel all open orders, liquidate intraday positions | Halts trading for 24h, alerts admin |
| 3 consecutive order rejections | Pause execution loop | Notify via Telegram / Discord |
| Latency to broker > 1500ms | Switch to reduced sizing mode | Log in [[Trading Logs & Experiments]] |
| API disconnect > 30 seconds | Emergency close on active broker | Fallback to [[Broker & Execution Engine]] |

---
*Related Notes:* [[Risk Management]] | [[Broker & Execution Engine]] | [[System Architecture]]
