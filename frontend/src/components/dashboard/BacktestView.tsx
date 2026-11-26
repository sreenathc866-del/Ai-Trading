import React, { useState } from 'react';
import type { BacktestPerformanceReport } from '../../types';
import { Play, RotateCcw, BarChart3 } from 'lucide-react';

interface BacktestViewProps {
  symbol: string;
  onRunBacktest: (strategy: string, timeframe: string) => void;
  isLoading: boolean;
  report: BacktestPerformanceReport | null;
}

export const BacktestView: React.FC<BacktestViewProps> = ({ symbol, onRunBacktest, isLoading, report }) => {
  const [strategy, setStrategy] = useState("EMA_MOMENTUM_CONFLUENCE");
  const [timeframe, setTimeframe] = useState("FIFTEEN_MINUTE");

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#232936] pb-4">
        <div>
          <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-400" />
            HISTORICAL BACKTESTING ENGINE
          </h2>
          <p className="text-[11px] text-gray-400">
            Walk-forward simulation &bull; Factoring 0.5% risk rule, 0.05% slippage & brokerage
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="bg-[#0E121A] border border-[#232936] text-xs rounded-lg px-3 py-1.5 text-gray-300 outline-none focus:border-blue-500"
          >
            <option value="EMA_MOMENTUM_CONFLUENCE">EMA 20/50 Momentum Confluence</option>
            <option value="MEAN_REVERSION_BB">Bollinger Mean Reversion</option>
            <option value="AI_BREAKOUT_CONFLUENCE">AI Multi-Timeframe Breakout</option>
          </select>

          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="bg-[#0E121A] border border-[#232936] text-xs rounded-lg px-3 py-1.5 text-gray-300 outline-none focus:border-blue-500"
          >
            <option value="FIVE_MINUTE">5m Chart</option>
            <option value="FIFTEEN_MINUTE">15m Chart</option>
            <option value="ONE_HOUR">1h Chart</option>
            <option value="ONE_DAY">Daily Chart</option>
          </select>

          <button
            onClick={() => onRunBacktest(strategy, timeframe)}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-bold text-white transition shadow-lg shadow-blue-600/20"
          >
            {isLoading ? <RotateCcw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run Backtest
          </button>
        </div>
      </div>

      {report ? (
        <div className="space-y-4">
          {/* Key Metric Tiles */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded bg-[#0E121A] border border-[#232936]">
              <div className="text-gray-400">Net Profit / ROI</div>
              <div className={`mt-1 font-mono font-bold text-base ${report.net_profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {report.net_profit >= 0 ? '+' : ''}₹{report.net_profit.toLocaleString('en-IN')}
                <span className="text-[11px] font-normal ml-1">({report.return_on_capital_pct}%)</span>
              </div>
            </div>

            <div className="p-3 rounded bg-[#0E121A] border border-[#232936]">
              <div className="text-gray-400">Win Rate (Out-of-sample)</div>
              <div className="mt-1 font-mono font-bold text-base text-blue-400">
                {report.win_rate}%
              </div>
              <div className="text-[10px] text-gray-500">
                {report.winning_trades}W / {report.losing_trades}L ({report.total_trades} trades)
              </div>
            </div>

            <div className="p-3 rounded bg-[#0E121A] border border-[#232936]">
              <div className="text-gray-400">Profit Factor / Sharpe</div>
              <div className="mt-1 font-mono font-bold text-base text-white">
                {report.profit_factor} / {report.sharpe_ratio}
              </div>
              <div className="text-[10px] text-gray-500">Gross Win ÷ Loss</div>
            </div>

            <div className="p-3 rounded bg-[#0E121A] border border-[#232936]">
              <div className="text-gray-400">Max Historical Drawdown</div>
              <div className="mt-1 font-mono font-bold text-base text-amber-400">
                {report.max_drawdown_pct}%
              </div>
              <div className="text-[10px] text-gray-500">Peak to valley</div>
            </div>
          </div>

          {/* Trade History Log Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-gray-400 font-semibold">
              <span>SIMULATED HISTORICAL TRADES ({report.trades.length})</span>
              <span>Total Fees Deducted: ₹{report.total_transaction_costs}</span>
            </div>

            <div className="overflow-x-auto max-h-56 overflow-y-auto border border-[#232936] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0E121A] text-gray-400 sticky top-0">
                  <tr className="border-b border-[#232936]">
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">SIDE</th>
                    <th className="py-2 px-3">ENTRY</th>
                    <th className="py-2 px-3">EXIT</th>
                    <th className="py-2 px-3">QTY</th>
                    <th className="py-2 px-3">NET P&L</th>
                    <th className="py-2 px-3">REASON</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D222D]">
                  {report.trades.map((t) => {
                    const isWin = t.net_pnl > 0;
                    return (
                      <tr key={t.trade_id} className="hover:bg-gray-800/20">
                        <td className="py-2 px-3 font-mono text-gray-400">{t.trade_id}</td>
                        <td className="py-2 px-3">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            t.direction === 'BUY' ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'
                          }`}>
                            {t.direction}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono">₹{t.entry_price}</td>
                        <td className="py-2 px-3 font-mono">₹{t.exit_price}</td>
                        <td className="py-2 px-3 font-mono">{t.quantity}</td>
                        <td className={`py-2 px-3 font-mono font-bold ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isWin ? '+' : ''}₹{t.net_pnl}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-gray-400">{t.exit_reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-8 text-center text-xs text-gray-500">
          Click "Run Backtest" above to test the {strategy} on {symbol}.
        </div>
      )}
    </div>
  );
};
