import React, { useEffect, useState } from 'react';
import {
  Zap,
  Play,
  Pause,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Lock,
  RefreshCw,
  XOctagon,
  Layers,
  CheckCircle2,
  ArrowUpRight,
  Target,
} from 'lucide-react';
import { api } from '../../services/api';
import { LightweightCandleChart } from '../charts/LightweightCandleChart';
import type { AISpreadSignal, Candle, FnoPosition, FnoSummary, OptionChainResponse } from '../../types';

interface FnoWorkspaceProps {
  fnoSummary: FnoSummary | null;
  onRefreshFnoSummary: () => Promise<void>;
  onOpenIndexChart: (indexName: 'NIFTY 50' | 'BANKNIFTY') => void;
}

export const FnoWorkspace: React.FC<FnoWorkspaceProps> = ({
  fnoSummary,
  onRefreshFnoSummary,
  onOpenIndexChart,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<'NIFTY' | 'BANKNIFTY'>('NIFTY');
  const [selectedExpiry, setSelectedExpiry] = useState<string>('');
  const [chain, setChain] = useState<OptionChainResponse | null>(null);
  const [aiSpread, setAiSpread] = useState<AISpreadSignal | null>(null);
  const [indexCandles, setIndexCandles] = useState<Candle[]>([]);
  const [chartTimeframe, setChartTimeframe] = useState<string>('FIFTEEN_MINUTE');
  const [isLoadingCandles, setIsLoadingCandles] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(false);

  // User-typed custom Max Loss & Profit Goal in Rupees
  const [maxLossInput, setMaxLossInput] = useState<string>(() => {
    return localStorage.getItem('fno_custom_max_loss_inr') || '1000';
  });
  const [profitGoalInput, setProfitGoalInput] = useState<string>(() => {
    return localStorage.getItem('fno_custom_profit_goal_inr') || '1500';
  });
  const [maxCapitalInput, setMaxCapitalInput] = useState<string>(() => {
    return localStorage.getItem('fno_custom_max_capital_inr') || '12000';
  });

  const [isAutoRunning, setIsAutoRunning] = useState<boolean>(() => {
    return localStorage.getItem('fno_auto_trade_running') === 'true';
  });
  const [isTriggeringAuto, setIsTriggeringAuto] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [riskModal, setRiskModal] = useState<{
    risk_tags: string[];
    reason: string;
    pendingAction: 'START_AUTO' | 'SCAN_ONCE';
  } | null>(null);
  const [orderTabFilter, setOrderTabFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');

  // Inline Single-Leg Option Order Ticket (when clicking Buy/Sell in Option Chain)
  const [ticket, setTicket] = useState<{
    symbol: string;
    direction: 'BUY' | 'SELL';
    ltp: number;
    lots: number;
    sl: number;
    target: number;
    lotSize: number;
  } | null>(null);

  const loadFnoMarketData = async (idx: 'NIFTY' | 'BANKNIFTY', exp?: string) => {
    setIsLoading(true);
    try {
      const [chainData, spreadData] = await Promise.all([
        api.getFnoOptionChain(idx, exp).catch(() => null),
        api.getFnoAiSpread(idx, exp).catch(() => null),
      ]);
      if (chainData) {
        setChain(chainData);
        if (!exp && chainData.expiry) setSelectedExpiry(chainData.expiry);
      }
      if (spreadData) setAiSpread(spreadData);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFnoMarketData(selectedIndex, selectedExpiry || undefined);
    const refresh20s = setInterval(() => {
      loadFnoMarketData(selectedIndex, selectedExpiry || undefined);
    }, 20000);
    return () => clearInterval(refresh20s);
  }, [selectedIndex, selectedExpiry]);

  useEffect(() => {
    let active = true;
    setIsLoadingCandles(true);
    const symbolKey = selectedIndex === 'NIFTY' ? 'NIFTY 50' : 'BANKNIFTY';
    api.getCandles(symbolKey, chartTimeframe)
      .then((data) => {
        if (active && Array.isArray(data) && data.length > 0) {
          setIndexCandles(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingCandles(false);
      });
    return () => { active = false; };
  }, [selectedIndex, chartTimeframe]);

  // Sync user-typed Max Loss & Max Capital immediately when changed or blurred
  const applyRiskLimits = async (nextAutoState?: boolean) => {
    const parsedLoss = Math.max(100, Number(maxLossInput) || 1000);
    const parsedGoal = Math.max(0, Number(profitGoalInput) || 0);
    const parsedCap = Math.max(0, Number(maxCapitalInput) || 0);
    localStorage.setItem('fno_custom_max_loss_inr', String(parsedLoss));
    localStorage.setItem('fno_custom_profit_goal_inr', String(parsedGoal));
    localStorage.setItem('fno_custom_max_capital_inr', String(parsedCap));
    try {
      await api.setFnoRiskLimit({
        max_loss_inr: parsedLoss,
        profit_target_inr: parsedGoal,
        max_capital_inr: parsedCap,
        auto_trade_active: nextAutoState,
      });
      await onRefreshFnoSummary();
    } catch (err: any) {
      setActionMsg(err?.message || 'Could not update F&O risk limit');
    }
  };

  // Auto-scan interval when F&O AI Auto-Trade is ON
  useEffect(() => {
    if (!isAutoRunning) return;
    if (fnoSummary?.locked_for_day) {
      setIsAutoRunning(false);
      localStorage.setItem('fno_auto_trade_running', 'false');
      return;
    }
    const timer = setInterval(() => {
      handleTriggerFnoAuto();
    }, 20000);
    return () => clearInterval(timer);
  }, [isAutoRunning, fnoSummary?.locked_for_day, selectedIndex]);

  const handleTriggerFnoAuto = async (allowRiskyDay: boolean = false) => {
    if (isTriggeringAuto) return;
    setIsTriggeringAuto(true);
    try {
      const parsedLoss = Math.max(100, Number(maxLossInput) || 1000);
      const parsedGoal = Math.max(0, Number(profitGoalInput) || 0);
      const parsedCap = Math.max(0, Number(maxCapitalInput) || 0);
      const res = await api.triggerFnoAutoTrade({
        index_name: selectedIndex,
        max_loss_inr: parsedLoss,
        profit_target_inr: parsedGoal,
        max_capital_inr: parsedCap,
        allow_risky_day: allowRiskyDay,
      });
      if (res.status === 'RISK_DAY_APPROVAL_REQUIRED') {
        setIsAutoRunning(false);
        localStorage.setItem('fno_auto_trade_running', 'false');
        const dr = (res as any).day_risk || fnoSummary?.day_risk;
        setRiskModal({
          risk_tags: dr?.risk_tags || ['HIGH RISK DAY'],
          reason: dr?.reason || res.message,
          pendingAction: 'SCAN_ONCE',
        });
        return;
      }
      setActionMsg(res.message);
      if (res.summary?.locked_for_day) {
        setIsAutoRunning(false);
        localStorage.setItem('fno_auto_trade_running', 'false');
      }
      await onRefreshFnoSummary();
    } catch (err: any) {
      setActionMsg(err?.message || 'F&O auto-trade scan failed');
    } finally {
      setIsTriggeringAuto(false);
    }
  };

  const handleToggleFnoAuto = async () => {
    if (fnoSummary?.locked_for_day) {
      setActionMsg(fnoSummary.lock_reason || 'F&O locked for today due to Max Loss / Profit Goal.');
      return;
    }
    const next = !isAutoRunning;
    if (next && fnoSummary?.day_risk?.is_high_risk && !fnoSummary?.day_risk?.approved_today) {
      setRiskModal({
        risk_tags: fnoSummary.day_risk.risk_tags,
        reason: fnoSummary.day_risk.reason,
        pendingAction: 'START_AUTO',
      });
      return;
    }
    setIsAutoRunning(next);
    localStorage.setItem('fno_auto_trade_running', String(next));
    await applyRiskLimits(next);
    if (next) {
      await handleTriggerFnoAuto();
    }
  };

  const handleApproveRiskDay = async () => {
    const pending = riskModal?.pendingAction || 'START_AUTO';
    setRiskModal(null);
    await api.approveFnoRiskDay();
    if (pending === 'START_AUTO') {
      setIsAutoRunning(true);
      localStorage.setItem('fno_auto_trade_running', 'true');
      await applyRiskLimits(true);
    }
    await handleTriggerFnoAuto(true);
  };

  const handleTakeSpread = async () => {
    if (!aiSpread) return;
    try {
      await applyRiskLimits();
      await api.placeFnoSpreadOrder({
        index_name: aiSpread.index,
        expiry: aiSpread.expiry,
        strategy_name: aiSpread.strategy_name,
        buy_symbol: aiSpread.buy_leg.symbol,
        sell_symbol: aiSpread.sell_leg.symbol,
        net_entry_premium: aiSpread.net_entry_premium,
        stop_loss_premium: aiSpread.stop_loss_premium,
        target_premium: aiSpread.target_premium,
        lots: 1,
        lot_size: aiSpread.lot_size,
      });
      setActionMsg(`Spread placed: ${aiSpread.title} (1 Lot)`);
      await onRefreshFnoSummary();
    } catch (err: any) {
      setActionMsg(err?.message || 'Failed to place spread order');
    }
  };

  const handlePlaceTicket = async () => {
    if (!ticket) return;
    try {
      await applyRiskLimits();
      await api.placeFnoSingleOrder({
        symbol: ticket.symbol,
        direction: ticket.direction,
        entry_price: ticket.ltp,
        stop_loss: ticket.sl,
        target: ticket.target,
        lots: ticket.lots,
        lot_size: ticket.lotSize,
      });
      setActionMsg(`Placed ${ticket.direction} ${ticket.symbol} (${ticket.lots} Lot) @ ₹${ticket.ltp}`);
      setTicket(null);
      await onRefreshFnoSummary();
    } catch (err: any) {
      setActionMsg(err?.message || 'Failed to place option order');
    }
  };

  const openPositions = fnoSummary?.open_positions || [];
  const closedTrades = fnoSummary?.closed_trades || [];
  const displayOrders: FnoPosition[] =
    orderTabFilter === 'OPEN'
      ? openPositions
      : orderTabFilter === 'CLOSED'
      ? closedTrades
      : [...openPositions, ...closedTrades];

  const fnoM2m = fnoSummary?.total_m2m || 0;
  const parsedMaxLoss = Math.max(100, Number(maxLossInput) || 1000);
  const fnoDrawdown = Math.abs(Math.min(fnoM2m, 0));
  const remainingBuffer = Math.max(0, parsedMaxLoss - fnoDrawdown);

  return (
    <div className="space-y-5">
      {/* CENTERED HIGH-RISK F&O DAY APPROVAL ALERT BOX */}
      {riskModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151922] border border-amber-500/50 rounded-2xl p-5 sm:p-6 shadow-2xl shadow-amber-950/40 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-white tracking-tight">
                  HIGH-RISK F&amp;O DAY DETECTED
                </h3>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {riskModal.risk_tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed bg-[#0E121A] border border-[#232936] rounded-xl p-3.5">
              {riskModal.reason}
              <span className="block mt-2 text-amber-300 font-semibold">
                Do you still want to allow F&amp;O Auto-Trade today?
              </span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => {
                  setRiskModal(null);
                  setActionMsg('Skipped F&O Auto-Trade today due to high-risk day warning.');
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#1E2430] hover:bg-gray-700 text-gray-200 font-bold text-xs transition border border-[#2A3244]"
              >
                Ignore &amp; Skip Today
              </button>
              <button
                onClick={handleApproveRiskDay}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs transition shadow-lg shadow-amber-600/25"
              >
                Yes, Proceed Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. SEPARATE F&O AI AUTO-TRADE & CUSTOM MAX LOSS (₹) CARD */}
      <div className="bg-[#151922] border border-purple-500/30 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#232936] pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-purple-600/15 text-purple-400 border border-purple-500/30">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white">F&O OPTIONS AI AUTO-TRADE</h2>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  (fnoSummary?.execution_mode || 'LIVE') === 'LIVE'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}>
                  {(fnoSummary?.execution_mode || 'LIVE') === 'LIVE' ? '● LIVE ANGEL ONE DEMAT' : 'PAPER MODE'}
                </span>
                {fnoSummary?.locked_for_day && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                    <Lock className="w-3 h-3" /> LOCKED TODAY
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Independent from Stocks • Automatically exits all F&O trades & stops if loss reaches your typed limit
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center bg-[#0E121A] border border-[#232936] p-1 rounded-lg text-[11px]">
              {(['LIVE', 'PAPER'] as const).map((m) => (
                <button
                  key={m}
                  onClick={async () => {
                    const parsedLoss = Math.max(100, Number(maxLossInput) || 1000);
                    const parsedGoal = Math.max(0, Number(profitGoalInput) || 0);
                    await api.setFnoRiskLimit({
                      max_loss_inr: parsedLoss,
                      profit_target_inr: parsedGoal,
                      execution_mode: m,
                    });
                    await onRefreshFnoSummary();
                  }}
                  className={`px-2.5 py-1 rounded font-bold transition ${
                    (fnoSummary?.execution_mode || 'LIVE') === m
                      ? m === 'LIVE'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-600 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              onClick={handleToggleFnoAuto}
              disabled={Boolean(fnoSummary?.locked_for_day)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition shadow-md disabled:opacity-50 ${
                isAutoRunning
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/25'
                  : 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/25'
              }`}
            >
              {isAutoRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isAutoRunning ? 'F&O Auto-Trade: ON' : 'Start F&O AI Auto-Trade'}</span>
            </button>

            <button
              onClick={() => handleTriggerFnoAuto()}
              disabled={isTriggeringAuto || Boolean(fnoSummary?.locked_for_day)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E121A] hover:bg-gray-800 border border-[#232936] text-xs font-semibold text-gray-200 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTriggeringAuto ? 'animate-spin' : ''}`} />
              <span>Scan Once</span>
            </button>
          </div>
        </div>

        {/* Custom Typed Max Loss (₹) + Profit Goal (₹) + Max Capital (₹) + Live F&O M2M */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-[#0E121A] border border-rose-500/30 rounded-lg p-3">
            <label className="text-[10px] font-bold uppercase text-rose-400 flex items-center gap-1 mb-1">
              <ShieldAlert className="w-3.5 h-3.5" /> Type Your F&O Max Loss (₹)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-400">₹</span>
              <input
                type="number"
                min={100}
                step={100}
                value={maxLossInput}
                onChange={(e) => setMaxLossInput(e.target.value)}
                onBlur={() => applyRiskLimits()}
                className="w-full bg-[#151922] border border-[#2A3244] focus:border-rose-500 rounded px-2.5 py-1 text-sm font-mono font-bold text-white outline-none"
                placeholder="1000"
              />
              <button
                onClick={() => applyRiskLimits()}
                className="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-[11px] font-bold"
              >
                Set
              </button>
            </div>
            <p className="text-[10px] text-gray-500 mt-1">
              Remaining buffer: <span className="text-gray-300 font-mono">₹{remainingBuffer.toFixed(0)}</span>
            </p>
          </div>

          <div className="bg-[#0E121A] border border-emerald-500/30 rounded-lg p-3">
            <label className="text-[10px] font-bold uppercase text-emerald-400 flex items-center gap-1 mb-1">
              <Target className="w-3.5 h-3.5" /> F&O Daily Profit Goal (₹)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-400">₹</span>
              <input
                type="number"
                min={0}
                step={100}
                value={profitGoalInput}
                onChange={(e) => setProfitGoalInput(e.target.value)}
                onBlur={() => applyRiskLimits()}
                className="w-full bg-[#151922] border border-[#2A3244] focus:border-emerald-500 rounded px-2.5 py-1 text-sm font-mono font-bold text-white outline-none"
                placeholder="1500"
              />
            </div>
            <p className="text-[10px] text-gray-500 mt-1">Auto-locks profit when reached</p>
          </div>

          <div className="bg-[#0E121A] border border-blue-500/30 rounded-lg p-3">
            <label className="text-[10px] font-bold uppercase text-blue-400 flex items-center gap-1 mb-1">
              💰 Max Capital for F&amp;O (₹)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-400">₹</span>
              <input
                type="number"
                min={0}
                step={1000}
                value={maxCapitalInput}
                onChange={(e) => setMaxCapitalInput(e.target.value)}
                onBlur={() => applyRiskLimits()}
                className="w-full bg-[#151922] border border-[#2A3244] focus:border-blue-500 rounded px-2.5 py-1 text-sm font-mono font-bold text-white outline-none"
                placeholder="12000"
              />
              <button
                onClick={() => applyRiskLimits()}
                className="px-2.5 py-1 rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-[11px] font-bold"
              >
                Set
              </button>
            </div>
            <p className="text-[10px] text-gray-500 mt-1">0 = Full Demat Balance</p>
          </div>

          <div className="bg-[#0E121A] border border-[#232936] rounded-lg p-3">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">Today's F&O P&L</span>
            <span className={`text-xl font-mono font-bold mt-1 block ${fnoM2m >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fnoM2m >= 0 ? '+' : ''}₹{fnoM2m.toFixed(2)}
            </span>
            <span className="text-[10px] text-gray-500">
              {openPositions.length} Open • {closedTrades.length} Closed
            </span>
          </div>

          <div className="bg-[#0E121A] border border-[#232936] rounded-lg p-3 flex flex-col justify-between">
            <span className="text-[10px] font-bold uppercase text-gray-400">F&O Win Rate</span>
            <span className="text-xl font-mono font-bold text-blue-400">
              {(fnoSummary?.total_trades || 0) > 0 ? `${fnoSummary?.win_rate}%` : '--'}
            </span>
            <span className="text-[10px] text-gray-500">
              {fnoSummary?.winning_trades || 0}W / {fnoSummary?.losing_trades || 0}L (Max 7 trades/day)
            </span>
          </div>
        </div>

        {(fnoSummary?.lock_reason || actionMsg || fnoSummary?.last_auto_message) && (
          <div className={`p-3 rounded-lg text-xs border ${
            fnoSummary?.locked_for_day
              ? 'bg-rose-950/40 border-rose-700/60 text-rose-200'
              : 'bg-blue-950/30 border-blue-800/50 text-blue-200'
          }`}>
            {fnoSummary?.lock_reason || actionMsg || fnoSummary?.last_auto_message}
          </div>
        )}
      </div>

      {/* 2. EMBEDDED LIVE INDEX CHART (INCLUDES YESTERDAY'S & TODAY'S CANDLES) */}
      <LightweightCandleChart
        symbol={selectedIndex === 'NIFTY' ? 'NIFTY 50' : 'BANKNIFTY'}
        candles={indexCandles}
        timeframe={chartTimeframe}
        onTimeframeChange={(tf) => setChartTimeframe(tf)}
        isLoading={isLoadingCandles}
      />

      {/* 3. INDEX SELECTOR + AI DEBIT SPREAD SETUP CARD */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[#151922] border border-[#232936] rounded-xl p-4 space-y-4">
          {/* Index & Expiry Bar (Groww Style) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              {(['NIFTY', 'BANKNIFTY'] as const).map((idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSelectedExpiry('');
                    setSelectedIndex(idx);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    selectedIndex === idx
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-[#0E121A] text-gray-400 hover:text-white border border-[#232936]'
                  }`}
                >
                  {idx}
                </button>
              ))}
              {chain && (
                <div className="flex items-center gap-2 ml-2 text-xs">
                  <span className="font-mono font-bold text-white">Spot: {chain.spot.toFixed(2)}</span>
                  <button
                    onClick={() => onOpenIndexChart(selectedIndex === 'NIFTY' ? 'NIFTY 50' : 'BANKNIFTY')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 hover:bg-blue-500/20 text-[11px] font-semibold"
                  >
                    Index Chart <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedExpiry}
                onChange={(e) => setSelectedExpiry(e.target.value)}
                className="bg-[#0E121A] border border-[#232936] rounded-lg px-2.5 py-1.5 text-xs text-gray-200 outline-none"
              >
                {(chain?.expiries || []).map((exp) => (
                  <option key={exp} value={exp}>
                    Expiry: {exp}
                  </option>
                ))}
              </select>
              <button
                onClick={() => loadFnoMarketData(selectedIndex, selectedExpiry || undefined)}
                className="p-1.5 rounded-lg bg-[#0E121A] border border-[#232936] text-gray-400 hover:text-white"
                title="Refresh Option Chain"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Option Chain Table (CE | STRIKE | PE) */}
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-center border-collapse text-xs">
              <thead className="sticky top-0 bg-[#0E121A] z-10">
                <tr className="border-b border-[#232936] text-[10px] uppercase text-gray-400">
                  <th className="py-2 px-2">CE OI</th>
                  <th className="py-2 px-2">CALL LTP</th>
                  <th className="py-2 px-2">CE Action</th>
                  <th className="py-2 px-2 bg-[#1B212D] text-white">STRIKE</th>
                  <th className="py-2 px-2">PE Action</th>
                  <th className="py-2 px-2">PUT LTP</th>
                  <th className="py-2 px-2">PE OI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D222D]">
                {(!chain || chain.rows.length === 0) ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-gray-400">
                      {isLoading ? (
                        <span className="text-blue-400 animate-pulse">Loading live Angel One Option Chain...</span>
                      ) : (
                        <button
                          onClick={() => loadFnoMarketData(selectedIndex, selectedExpiry || undefined)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                        >
                          Reload Option Chain
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  chain.rows.map((row) => (
                  <tr key={row.strike} className={row.is_atm ? 'bg-blue-600/15' : 'hover:bg-gray-800/30'}>
                    <td className="py-2 px-2 font-mono text-[11px] text-gray-400">
                      {(row.ce.oi / 100000).toFixed(1)}L
                    </td>
                    <td className="py-2 px-2 font-mono font-bold text-emerald-400">₹{row.ce.ltp.toFixed(2)}</td>
                    <td className="py-2 px-2">
                      <button
                        onClick={() =>
                          setTicket({
                            symbol: row.ce.symbol,
                            direction: 'BUY',
                            ltp: row.ce.ltp,
                            lots: 1,
                            sl: Math.round(row.ce.ltp * 0.8 * 100) / 100,
                            target: Math.round(row.ce.ltp * 1.4 * 100) / 100,
                            lotSize: chain?.lot_size || 75,
                          })
                        }
                        className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 text-[10px] font-bold"
                      >
                        Buy CE
                      </button>
                    </td>
                    <td className={`py-2 px-2 font-mono font-extrabold bg-[#151A24] ${row.is_atm ? 'text-blue-400' : 'text-white'}`}>
                      {row.strike} {row.is_atm && <span className="text-[9px] text-blue-300 block">ATM</span>}
                    </td>
                    <td className="py-2 px-2">
                      <button
                        onClick={() =>
                          setTicket({
                            symbol: row.pe.symbol,
                            direction: 'BUY',
                            ltp: row.pe.ltp,
                            lots: 1,
                            sl: Math.round(row.pe.ltp * 0.8 * 100) / 100,
                            target: Math.round(row.pe.ltp * 1.4 * 100) / 100,
                            lotSize: chain?.lot_size || 75,
                          })
                        }
                        className="px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-[10px] font-bold"
                      >
                        Buy PE
                      </button>
                    </td>
                    <td className="py-2 px-2 font-mono font-bold text-rose-400">₹{row.pe.ltp.toFixed(2)}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-gray-400">
                      {(row.pe.oi / 100000).toFixed(1)}L
                    </td>
                  </tr>
                ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: AI Spread Card + Manual Ticket */}
        <div className="space-y-4">
          {aiSpread && (
            <div className="bg-[#151922] border border-blue-500/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> AI DEBIT SPREAD SETUP
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  aiSpread.actionable
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                }`}>
                  Score {aiSpread.setup_score}/100
                </span>
              </div>

              <p className="text-sm font-bold text-white">{aiSpread.title}</p>

              <div className="space-y-1.5 text-xs bg-[#0E121A] border border-[#232936] rounded-lg p-3">
                <div className="flex justify-between">
                  <span className="text-emerald-400 font-semibold">BUY {aiSpread.buy_leg.strike} {aiSpread.buy_leg.option_type}</span>
                  <span className="font-mono text-white">₹{aiSpread.buy_leg.ltp.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-rose-400 font-semibold">SELL {aiSpread.sell_leg.strike} {aiSpread.sell_leg.option_type}</span>
                  <span className="font-mono text-white">₹{aiSpread.sell_leg.ltp.toFixed(2)}</span>
                </div>
                <div className="border-t border-[#1E2430] pt-1.5 flex justify-between text-[11px]">
                  <span className="text-gray-400">Net Cost (1 Lot = {aiSpread.lot_size})</span>
                  <span className="font-mono font-bold text-blue-400">₹{aiSpread.net_cost_inr.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-[#0E121A] rounded p-2 border border-[#232936]">
                  <span className="text-[10px] text-gray-500 block">Risk (SL)</span>
                  <span className="font-mono font-bold text-rose-400">₹{aiSpread.risk_inr.toFixed(0)}</span>
                </div>
                <div className="bg-[#0E121A] rounded p-2 border border-[#232936]">
                  <span className="text-[10px] text-gray-500 block">Target</span>
                  <span className="font-mono font-bold text-emerald-400">+₹{aiSpread.reward_inr.toFixed(0)}</span>
                </div>
                <div className="bg-[#0E121A] rounded p-2 border border-[#232936]">
                  <span className="text-[10px] text-gray-500 block">Charges</span>
                  <span className="font-mono font-bold text-gray-300">~₹{aiSpread.estimated_charges.toFixed(0)}</span>
                </div>
              </div>

              <button
                onClick={handleTakeSpread}
                disabled={Boolean(fnoSummary?.locked_for_day)}
                className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/25 transition disabled:opacity-50"
              >
                Take Spread Trade (1 Lot)
              </button>
            </div>
          )}

          {ticket && (
            <div className="bg-[#151922] border border-emerald-500/40 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">{ticket.symbol}</span>
                <button onClick={() => setTicket(null)} className="text-gray-400 hover:text-white">✕</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-400 block">Lots (1 = {ticket.lotSize})</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={ticket.lots}
                    onChange={(e) => setTicket({ ...ticket, lots: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full bg-[#0E121A] border border-[#232936] rounded px-2 py-1 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-400 block">Entry LTP</label>
                  <input
                    type="number"
                    value={ticket.ltp}
                    readOnly
                    className="w-full bg-[#0E121A] border border-[#232936] rounded px-2 py-1 font-mono text-gray-300"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-rose-400 block">Stop Loss</label>
                  <input
                    type="number"
                    step="0.5"
                    value={ticket.sl}
                    onChange={(e) => setTicket({ ...ticket, sl: Number(e.target.value) || 0 })}
                    className="w-full bg-[#0E121A] border border-[#232936] rounded px-2 py-1 font-mono text-rose-400"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-emerald-400 block">Target</label>
                  <input
                    type="number"
                    step="0.5"
                    value={ticket.target}
                    onChange={(e) => setTicket({ ...ticket, target: Number(e.target.value) || 0 })}
                    className="w-full bg-[#0E121A] border border-[#232936] rounded px-2 py-1 font-mono text-emerald-400"
                  />
                </div>
              </div>
              <button
                onClick={handlePlaceTicket}
                disabled={Boolean(fnoSummary?.locked_for_day)}
                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition disabled:opacity-50"
              >
                Buy {ticket.lots} Lot @ ₹{(ticket.ltp * ticket.lots * ticket.lotSize).toLocaleString('en-IN')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3. SEPARATE F&O ORDERS & ACTIVE TRADES LEDGER */}
      <div className="bg-[#151922] border border-[#232936] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              F&O ORDERS & ACTIVE POSITIONS (OPTIONS ONLY)
            </h3>
            <p className="text-xs text-gray-400">
              Separated from Stocks • Spreads are grouped as 1 position
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="bg-[#0E121A] border border-[#232936] p-1 rounded-lg flex text-xs">
              {(['ALL', 'OPEN', 'CLOSED'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setOrderTabFilter(f)}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    orderTabFilter === f ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            {openPositions.length > 0 && (
              <button
                onClick={async () => {
                  await api.exitAllFnoPositions();
                  await onRefreshFnoSummary();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
              >
                <XOctagon className="w-3.5 h-3.5" /> EXIT ALL F&O
              </button>
            )}
          </div>
        </div>

        {displayOrders.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-500 bg-[#0E121A] rounded-xl border border-[#232936]">
            No F&O option orders yet today. Take an AI Debit Spread or select any strike from the Option Chain above.
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#232936] text-gray-400 text-[11px] uppercase">
                  <th className="py-2.5 px-3">Contract / Spread</th>
                  <th className="py-2.5 px-3">Lots (Qty)</th>
                  <th className="py-2.5 px-3">Entry</th>
                  <th className="py-2.5 px-3">LTP / Exit</th>
                  <th className="py-2.5 px-3">SL</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">P&L</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D222D]">
                {displayOrders.map((pos) => {
                  const isOpen = pos.status === 'OPEN';
                  const pnl = isOpen ? pos.unrealized_pnl : (pos.realized_pnl || 0);
                  const isProfit = pnl >= 0;
                  return (
                    <tr
                      key={pos.id}
                      onClick={() => onOpenIndexChart(pos.underlying === 'BANKNIFTY' ? 'BANKNIFTY' : 'NIFTY 50')}
                      className="hover:bg-purple-600/10 cursor-pointer transition"
                    >
                      <td className="py-3 px-3 font-bold text-white">
                        {pos.symbol}
                        <span className="ml-2 text-[10px] text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded">
                          Chart ↗
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-gray-300">
                        {pos.lots} Lot ({pos.quantity})
                      </td>
                      <td className="py-3 px-3 font-mono text-gray-300">₹{pos.entry_price.toFixed(2)}</td>
                      <td className="py-3 px-3 font-mono font-bold text-white">
                        ₹{(pos.exit_price || pos.current_price).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 font-mono text-rose-400">₹{pos.stop_loss.toFixed(2)}</td>
                      <td className="py-3 px-3 font-mono text-emerald-400">₹{pos.target.toFixed(2)}</td>
                      <td className="py-3 px-3">
                        <span className={`font-mono font-bold flex items-center gap-1 ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isProfit ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                          {isProfit ? '+' : ''}₹{pnl.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[11px] font-mono text-gray-300">
                        {isOpen ? 'OPEN' : `CLOSED (${pos.exit_reason || 'DONE'})`}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {isOpen ? (
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              await api.closeFnoPosition(pos.id, pos.current_price);
                              await onRefreshFnoSummary();
                            }}
                            className="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 text-[11px] font-bold"
                          >
                            Exit
                          </button>
                        ) : (
                          <span className="text-gray-500 inline-flex items-center gap-1 text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Settled
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile F&O Orders Cards */}
          <div className="block md:hidden space-y-3">
            {displayOrders.map((pos) => {
              const isOpen = pos.status === 'OPEN';
              const pnl = isOpen ? pos.unrealized_pnl : (pos.realized_pnl || 0);
              const isProfit = pnl >= 0;
              return (
                <div
                  key={pos.id}
                  onClick={() => onOpenIndexChart(pos.underlying === 'BANKNIFTY' ? 'BANKNIFTY' : 'NIFTY 50')}
                  className="p-3.5 rounded-lg bg-[#0E121A] border border-[#232936] space-y-2 text-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{pos.symbol}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isOpen ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-800 text-gray-400'}`}>
                      {isOpen ? 'OPEN' : 'CLOSED'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-[#1E2430]">
                    <div><span className="text-gray-500">Entry:</span> <span className="font-mono text-gray-200">₹{pos.entry_price.toFixed(2)}</span></div>
                    <div><span className="text-gray-500">LTP/Exit:</span> <span className="font-mono font-bold text-white">₹{(pos.exit_price || pos.current_price).toFixed(2)}</span></div>
                    <div><span className="text-gray-500">SL:</span> <span className="font-mono text-rose-400">₹{pos.stop_loss.toFixed(2)}</span></div>
                    <div><span className="text-gray-500">Target:</span> <span className="font-mono text-emerald-400">₹{pos.target.toFixed(2)}</span></div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#1E2430]">
                    <span className={`font-mono font-bold text-sm ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {isProfit ? '+' : ''}₹{pnl.toFixed(2)}
                    </span>
                    {isOpen ? (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.closeFnoPosition(pos.id, pos.current_price);
                          await onRefreshFnoSummary();
                        }}
                        className="px-3 py-1 rounded bg-rose-600 text-white font-bold text-xs"
                      >
                        Exit Trade
                      </button>
                    ) : (
                      <span className="text-[11px] text-gray-500 font-mono">{pos.exit_reason || 'Settled'}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </>
        )}
      </div>
    </div>
  );
};
