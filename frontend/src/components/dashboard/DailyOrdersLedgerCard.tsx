import React, { useState } from 'react';
import { 
  Activity, 
  TrendingUp, 
  TrendingDown, 
  XOctagon, 
  AlertTriangle, 
  CheckCircle2, 
  Clock,
  ArrowUpRight
} from 'lucide-react';
import type { PaperPosition } from '../../types';

interface DailyOrdersLedgerProps {
  openPositions: PaperPosition[];
  closedTrades: PaperPosition[];
  onClosePosition: (id: string, currentPrice: number) => void;
  onExitAllPositions: () => void;
  isExitingAll?: boolean;
  onSelectTrade?: (pos: PaperPosition) => void;
}

export const DailyOrdersLedgerCard: React.FC<DailyOrdersLedgerProps> = ({
  openPositions,
  closedTrades,
  onClosePosition,
  onExitAllPositions,
  isExitingAll = false,
  onSelectTrade
}) => {
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [showConfirmPanic, setShowConfirmPanic] = useState(false);

  const displayOrders = filter === 'OPEN'
    ? openPositions
    : filter === 'CLOSED'
    ? closedTrades
    : [...openPositions, ...closedTrades];

  const handlePanicClick = () => {
    if (openPositions.length === 0) return;
    setShowConfirmPanic(true);
  };

  const confirmPanicExit = () => {
    setShowConfirmPanic(false);
    onExitAllPositions();
  };

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-3 sm:p-5 space-y-4 shadow-sm w-full max-w-full overflow-x-hidden">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-600/10 text-emerald-400 border border-emerald-500/20 flex-shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                TODAY'S ORDERS & ACTIVE TRADES
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                {openPositions.length} OPEN &bull; {closedTrades.length} CLOSED
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Live ledger of all intraday positions with manual single-click square-off controls
            </p>
          </div>
        </div>

        {/* Filter Tabs & Panic Exit Button */}
        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <div className="bg-[#0E121A] border border-[#232936] p-1 rounded-lg flex items-center text-xs">
            <button
              onClick={() => setFilter('ALL')}
              className={`px-2.5 py-1 rounded font-semibold transition ${
                filter === 'ALL' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
              }`}
            >
              All ({openPositions.length + closedTrades.length})
            </button>
            <button
              onClick={() => setFilter('OPEN')}
              className={`px-2.5 py-1 rounded font-semibold transition ${
                filter === 'OPEN' ? 'bg-emerald-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
              }`}
            >
              Open ({openPositions.length})
            </button>
            <button
              onClick={() => setFilter('CLOSED')}
              className={`px-2.5 py-1 rounded font-semibold transition ${
                filter === 'CLOSED' ? 'bg-gray-700 text-white shadow-sm' : 'text-gray-400 hover:text-white'
              }`}
            >
              Closed ({closedTrades.length})
            </button>
          </div>

          {openPositions.length > 0 && (
            <button
              onClick={handlePanicClick}
              disabled={isExitingAll}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg shadow-rose-600/30 transition disabled:opacity-50"
              title="Immediately close all open trades at market price"
            >
              <XOctagon className="w-3.5 h-3.5" />
              <span>{isExitingAll ? 'Exiting All...' : 'PANIC EXIT ALL'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Panic Confirmation Dialog */}
      {showConfirmPanic && (
        <div className="p-3.5 rounded-lg bg-rose-950/40 border border-rose-800/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-rose-300">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>
              <strong>Confirm Panic Exit:</strong> Are you sure you want to immediately square off all {openPositions.length} open position(s) at current market prices?
            </span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              onClick={() => setShowConfirmPanic(false)}
              className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold"
            >
              Cancel
            </button>
            <button
              onClick={confirmPanicExit}
              className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold"
            >
              Yes, Exit All Now
            </button>
          </div>
        </div>
      )}

      {/* Orders List / Table */}
      {displayOrders.length === 0 ? (
        <div className="py-12 text-center text-xs text-gray-500 bg-[#0E121A] rounded-xl border border-[#232936] space-y-2">
          <Clock className="w-7 h-7 mx-auto text-gray-600" />
          <p className="font-medium text-gray-400">No orders recorded for today yet.</p>
          <p className="text-[11px] text-gray-600 max-w-sm mx-auto">
            Click <strong>"Daily Market Open Auto-Trade"</strong> at 09:15 AM or select a stock from the Scanner to take your first trade.
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE VIEW (Medium/Large Screens) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#232936] text-gray-400 text-[11px] font-semibold uppercase tracking-wider bg-[#0E121A]/50">
                  <th className="py-2.5 px-3">Symbol & Direction</th>
                  <th className="py-2.5 px-3">Qty</th>
                  <th className="py-2.5 px-3">Entry Price</th>
                  <th className="py-2.5 px-3">Current / Exit</th>
                  <th className="py-2.5 px-3">Stop Loss</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">P&L</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D222D]">
                {displayOrders.map((pos) => {
                  const isOpen = pos.status === 'OPEN';
                  const isBuy = pos.direction === 'BUY';
                  const pnl = isOpen ? (pos.unrealized_pnl || 0) : (pos.realized_pnl || 0);
                  const isProfit = pnl >= 0;

                  return (
                    <tr
                      key={pos.id}
                      onClick={() => onSelectTrade && onSelectTrade(pos)}
                      className="hover:bg-blue-600/10 cursor-pointer transition group"
                      title={`Click to open ${pos.symbol} chart & trade setup`}
                    >
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white group-hover:text-blue-400 transition text-xs">{pos.symbol}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                            isBuy ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}>
                            {pos.direction}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-400/80 group-hover:text-blue-300 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.5 rounded">
                            Chart <ArrowUpRight className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-medium text-gray-200">{pos.quantity}</td>
                      <td className="py-3 px-3 font-mono text-gray-300">₹{pos.entry_price.toFixed(2)}</td>
                      <td className="py-3 px-3 font-mono font-bold text-white">
                        ₹{(pos.current_price || pos.exit_price || pos.entry_price).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 font-mono text-rose-400">₹{pos.stop_loss.toFixed(2)}</td>
                      <td className="py-3 px-3 font-mono text-emerald-400">₹{pos.target.toFixed(2)}</td>
                      <td className="py-3 px-3">
                        <span className={`font-mono font-bold flex items-center gap-1 ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isProfit ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                          {isProfit ? '+' : ''}₹{pnl.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {isOpen ? (
                          <span className="flex items-center gap-1.5 text-emerald-400 font-semibold text-[11px]">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            OPEN
                          </span>
                        ) : (
                          <span className="text-gray-400 text-[11px] font-mono">
                            CLOSED ({pos.exit_reason || 'DONE'})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {isOpen ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onClosePosition(pos.id, pos.current_price || pos.entry_price);
                            }}
                            className="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 hover:text-rose-300 border border-rose-500/30 text-[11px] font-bold transition"
                            title="Manually exit this position at current price"
                          >
                            Exit Trade
                          </button>
                        ) : (
                          <span className="text-gray-500 text-[11px] flex items-center justify-end gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-gray-500" /> Settled
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* MOBILE CARDS VIEW (Small Screens / Phones) */}
          <div className="block md:hidden space-y-3">
            {displayOrders.map((pos) => {
              const isOpen = pos.status === 'OPEN';
              const isBuy = pos.direction === 'BUY';
              const pnl = isOpen ? (pos.unrealized_pnl || 0) : (pos.realized_pnl || 0);
              const isProfit = pnl >= 0;

              return (
                <div
                  key={pos.id}
                  onClick={() => onSelectTrade && onSelectTrade(pos)}
                  className="p-3.5 rounded-lg bg-[#0E121A] hover:bg-[#131926] border border-[#232936] hover:border-blue-500/40 space-y-2.5 text-xs cursor-pointer transition"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm">{pos.symbol}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                        isBuy ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}>
                        {pos.direction} &bull; {pos.quantity} Qty
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-400 bg-blue-500/10 border border-blue-500/20 px-1.5 py-0.5 rounded">
                        Chart <ArrowUpRight className="w-2.5 h-2.5" />
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isOpen ? (
                        <span className="flex items-center gap-1 text-emerald-400 font-semibold text-[10px] bg-emerald-500/10 px-2 py-0.5 rounded">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          LIVE
                        </span>
                      ) : (
                        <span className="text-gray-400 text-[10px] bg-gray-800 px-2 py-0.5 rounded">
                          CLOSED
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-[#1E2430]">
                    <div>
                      <span className="text-gray-500">Entry:</span>{' '}
                      <span className="font-mono text-gray-300">₹{pos.entry_price.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">LTP/Exit:</span>{' '}
                      <span className="font-mono font-bold text-white">
                        ₹{(pos.current_price || pos.exit_price || pos.entry_price).toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500">Stop Loss:</span>{' '}
                      <span className="font-mono text-rose-400">₹{pos.stop_loss.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Target:</span>{' '}
                      <span className="font-mono text-emerald-400">₹{pos.target.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#1E2430]">
                    <div>
                      <span className="text-gray-500 text-[10px] block">P&L:</span>
                      <span className={`font-mono font-bold text-sm ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isProfit ? '+' : ''}₹{pnl.toFixed(2)}
                      </span>
                    </div>

                    {isOpen ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onClosePosition(pos.id, pos.current_price || pos.entry_price);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md transition"
                      >
                        Exit Trade
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-500 font-mono">
                        {pos.exit_reason || 'Settled'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
