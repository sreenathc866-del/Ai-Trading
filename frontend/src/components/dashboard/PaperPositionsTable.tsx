import React from 'react';
import type { PaperPosition } from '../../types';
import { Wallet, XCircle, TrendingUp, TrendingDown, ArrowUpRight } from 'lucide-react';

interface PaperPositionsTableProps {
  positions: PaperPosition[];
  onClosePosition: (id: string, currentPrice: number) => void;
  onSelectTrade?: (pos: PaperPosition) => void;
}

export const PaperPositionsTable: React.FC<PaperPositionsTableProps> = ({ positions, onClosePosition, onSelectTrade }) => {
  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-amber-500/20 text-amber-400 p-1.5 rounded-lg border border-amber-500/30">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
              ACTIVE PAPER POSITIONS
              <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                SIMULATED EXECUTION
              </span>
            </h2>
            <p className="text-[11px] text-gray-400">Zero real risk &bull; Simulating brokerage & slippage</p>
          </div>
        </div>

        <div className="text-xs text-gray-400">
          Open Positions: <span className="font-bold text-white">{positions.length} / 3</span>
        </div>
      </div>

      {positions.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-500">
          No open paper trading positions. Execute an AI signal above to start a simulated position.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#232936] text-gray-400">
                <th className="py-2.5 font-medium">SYMBOL</th>
                <th className="py-2.5 font-medium">SIDE</th>
                <th className="py-2.5 font-medium">QTY</th>
                <th className="py-2.5 font-medium">ENTRY (SLIPPAGE)</th>
                <th className="py-2.5 font-medium">LTP</th>
                <th className="py-2.5 font-medium">STOP-LOSS</th>
                <th className="py-2.5 font-medium">TARGET</th>
                <th className="py-2.5 font-medium">UNREALIZED P&L</th>
                <th className="py-2.5 font-medium">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D222D]">
              {positions.map((pos) => {
                const isProfit = pos.unrealized_pnl >= 0;
                return (
                  <tr
                    key={pos.id}
                    onClick={() => onSelectTrade && onSelectTrade(pos)}
                    className="hover:bg-blue-600/10 cursor-pointer transition group"
                    title={`Click to open ${pos.symbol} chart & trade setup`}
                  >
                    <td className="py-3 font-bold text-white">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="group-hover:text-blue-400 transition">{pos.symbol}</span>
                        {pos.strategy_name?.includes('MANUAL') ? (
                          <span className="text-[9px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-1.5 py-0.5 rounded font-mono font-bold">
                            👤 MANUAL
                          </span>
                        ) : (
                          <span className="text-[9px] bg-purple-500/20 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 rounded font-mono font-bold">
                            🤖 AI AUTO
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-400/80 group-hover:text-blue-300 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.5 rounded">
                          Chart <ArrowUpRight className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        pos.direction === 'BUY'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}>
                        {pos.direction}
                      </span>
                    </td>
                    <td className="py-3 font-mono font-medium">{pos.quantity}</td>
                    <td className="py-3 font-mono">₹{pos.entry_price.toFixed(2)}</td>
                    <td className="py-3 font-mono font-bold text-white">₹{pos.current_price.toFixed(2)}</td>
                    <td className="py-3 font-mono text-rose-400">₹{pos.stop_loss.toFixed(2)}</td>
                    <td className="py-3 font-mono text-emerald-400">₹{pos.target.toFixed(2)}</td>
                    <td className="py-3">
                      <span className={`font-mono font-bold flex items-center gap-1 ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isProfit ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {isProfit ? '+' : ''}₹{pos.unrealized_pnl.toFixed(2)} ({pos.unrealized_pnl_pct}%)
                      </span>
                      <div className="text-[10px] text-gray-500 font-mono">Fees: ₹{pos.brokerage_cost}</div>
                    </td>
                    <td className="py-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onClosePosition(pos.id, pos.current_price);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 text-xs font-semibold transition"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Close
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
