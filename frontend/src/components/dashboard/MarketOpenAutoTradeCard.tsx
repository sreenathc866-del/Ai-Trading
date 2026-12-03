import React, { useState } from 'react';
import { 
  Play, 
  Pause, 
  Zap, 
  CheckCircle2, 
  ShieldCheck, 
  RefreshCw, 
  Clock, 
  AlertTriangle,
  ShieldAlert,
  Lock,
  Cpu,
  ChevronRight,
  TrendingUp,
  TrendingDown
} from 'lucide-react';
import { api } from '../../services/api';

import type { ExecutionMode } from '../../types';

interface MarketOpenAutoTradeProps {
  onTradeExecuted?: () => void;
  openPositionsCount: number;
  maxPositions?: number;
  isCircuitBreakerSafe?: boolean;
  totalCapital?: number;
  todayRealizedPnl?: number;
  dailyLossLimitPct?: number;
  onUpdateDailyLossLimitPct?: (val: number) => void;
  executionMode?: ExecutionMode;
  onModeChange?: (mode: ExecutionMode) => void;
  onNavigateToChart?: (sym?: string) => void;
}

export const MarketOpenAutoTradeCard: React.FC<MarketOpenAutoTradeProps> = ({
  onTradeExecuted,
  openPositionsCount,
  maxPositions = 6,
  isCircuitBreakerSafe = true,
  totalCapital = 0,
  todayRealizedPnl = 0,
  onUpdateDailyLossLimitPct,
  executionMode = "MANUAL",
  onModeChange,
  onNavigateToChart
}) => {
  const [isRunning, setIsRunning] = useState<boolean>(() => {
    const saved = localStorage.getItem('ai_auto_trade_running');
    if (saved !== null) return saved === 'true';
    return executionMode === "AUTOMATIC";
  });
  const [isTriggering, setIsTriggering] = useState(false);
  const [lastMessage, setLastMessage] = useState<string | null>(() => {
    return localStorage.getItem('ai_auto_trade_last_msg');
  });
  const [lastExecutedCount, setLastExecutedCount] = useState<number>(0);
  const [secondsUntilNextScan, setSecondsUntilNextScan] = useState<number>(60);
  const [evaluations, setEvaluations] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ai_auto_trade_evals') || '[]');
    } catch {
      return [];
    }
  });

  const [lossUnit, setLossUnit] = useState<'INR' | 'PCT'>('INR');
  const [maxLossAmount, setMaxLossAmount] = useState<number>(() => {
    const saved = localStorage.getItem('ai_auto_trade_max_loss');
    return saved ? Number(saved) : 500; // default to ₹500 if saved or first visit
  });
  const [profitTargetAmount, setProfitTargetAmount] = useState<number>(() => {
    const saved = localStorage.getItem('ai_auto_trade_profit_target');
    return saved ? Number(saved) : 1000; // default to ₹1,000 profit goal
  });
  const [maxStockCapital, setMaxStockCapital] = useState<number>(() => {
    const saved = localStorage.getItem('ai_auto_trade_max_capital');
    return saved ? Number(saved) : 15000; // default ₹15,000 cap so F&O keeps separate capital
  });
  const [customPct, setCustomPct] = useState<number>(0);

  const effectiveLossAmountInRupees = lossUnit === 'INR' 
    ? maxLossAmount 
    : totalCapital > 0 
    ? Math.round((totalCapital * customPct) / 100) 
    : 0;

  // Only able to start trade when user sets a loss amount > 0
  const isLossConfigured = effectiveLossAmountInRupees > 0;

  // Real-time loss and profit tracking
  const currentDrawdown = Math.abs(Math.min(todayRealizedPnl, 0));
  const isLossLimitBreached = isLossConfigured && currentDrawdown >= effectiveLossAmountInRupees;
  const isProfitTargetReached = profitTargetAmount > 0 && todayRealizedPnl >= profitTargetAmount;
  const remainingLossBuffer = isLossConfigured ? Math.max(0, effectiveLossAmountInRupees - currentDrawdown) : 0;

  const handleSetMaxLoss = (val: number) => {
    setMaxLossAmount(val);
    localStorage.setItem('ai_auto_trade_max_loss', val.toString());
  };

  const handleSetProfitTarget = (val: number) => {
    setProfitTargetAmount(val);
    localStorage.setItem('ai_auto_trade_profit_target', val.toString());
  };

  const handleSetMaxStockCapital = (val: number) => {
    setMaxStockCapital(val);
    localStorage.setItem('ai_auto_trade_max_capital', val.toString());
  };

  React.useEffect(() => {
    if (executionMode === 'AUTOMATIC' && !isRunning) {
      setIsRunning(true);
      localStorage.setItem('ai_auto_trade_running', 'true');
    }
  }, [executionMode]);

  const executeAutoScan = async () => {
    if (isTriggering || isLossLimitBreached || isProfitTargetReached || !isLossConfigured) return;
    setIsTriggering(true);
    try {
      const res = await api.triggerAutoTrade({
        max_acceptable_loss: effectiveLossAmountInRupees,
        max_loss_type: 'AMOUNT',
        profit_target: profitTargetAmount,
        max_capital: maxStockCapital > 0 ? maxStockCapital : undefined
      });

      if (res.status === 'DAILY_PROFIT_TARGET_REACHED' || res.status === 'DAILY_LOSS_LIMIT_REACHED' || res.status === 'BLOCKED_BY_RISK_GUARD') {
        setIsRunning(false);
        localStorage.setItem('ai_auto_trade_running', 'false');
        if (onModeChange) onModeChange("MANUAL");
      }

      setLastExecutedCount(res.executed_count || 0);
      setLastMessage(res.message);
      localStorage.setItem('ai_auto_trade_last_msg', res.message);

      if (res.evaluations && res.evaluations.length > 0) {
        setEvaluations(res.evaluations);
        localStorage.setItem('ai_auto_trade_evals', JSON.stringify(res.evaluations));
      }

      if (onUpdateDailyLossLimitPct && totalCapital > 0) {
        const computedPct = Math.round((effectiveLossAmountInRupees / totalCapital) * 1000) / 10;
        onUpdateDailyLossLimitPct(computedPct);
      }

      if (onTradeExecuted) {
        onTradeExecuted();
      }
    } catch (err: any) {
      const errMsg = err?.message || "Auto-scan completed with no entries.";
      setLastMessage(errMsg);
      localStorage.setItem('ai_auto_trade_last_msg', errMsg);
    } finally {
      setIsTriggering(false);
    }
  };

  // Keep latest scan function in a ref so the 60s interval never captures stale state
  const executeAutoScanRef = React.useRef(executeAutoScan);
  executeAutoScanRef.current = executeAutoScan;

  // If auto-trade was already active when the page opened, trigger an initial scan after 3s
  const hasTriggeredResumeScan = React.useRef(false);
  React.useEffect(() => {
    if (!isRunning || !isLossConfigured || isLossLimitBreached || isProfitTargetReached) return;
    if (hasTriggeredResumeScan.current) return;
    hasTriggeredResumeScan.current = true;
    const startupTimer = setTimeout(() => {
      executeAutoScanRef.current();
    }, 3000);
    return () => clearTimeout(startupTimer);
  }, [isRunning, isLossConfigured, isLossLimitBreached, isProfitTargetReached]);

  // Continuous background auto-scan loop every 60 seconds
  React.useEffect(() => {
    if (!isRunning || !isLossConfigured || isLossLimitBreached || isProfitTargetReached) return;

    const timer = setInterval(() => {
      setSecondsUntilNextScan((prev) => {
        if (prev <= 1) {
          setTimeout(() => executeAutoScanRef.current(), 0);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isRunning, isLossConfigured, isLossLimitBreached, isProfitTargetReached]);

  const handleToggleAutoTrade = async () => {
    if (isRunning) {
      setIsRunning(false);
      localStorage.setItem('ai_auto_trade_running', 'false');
      if (onModeChange) onModeChange("MANUAL");
      setLastMessage("Daily auto-trade paused. Orders will now require manual entry.");
      localStorage.setItem('ai_auto_trade_last_msg', "Daily auto-trade paused. Orders will now require manual entry.");
      return;
    }

    if (!isLossConfigured) {
      setLastMessage("Please enter your acceptable loss amount (₹) below before starting auto-trade.");
      return;
    }

    if (isLossLimitBreached) {
      setLastMessage(`Daily loss limit of ₹${effectiveLossAmountInRupees.toLocaleString('en-IN')} reached today. Auto-trade halted for capital safety.`);
      return;
    }

    setIsRunning(true);
    localStorage.setItem('ai_auto_trade_running', 'true');
    if (onModeChange) onModeChange("AUTOMATIC");
    setSecondsUntilNextScan(60);

    // Immediate initial scan
    await executeAutoScan();
  };

  return (
    <div className={`rounded-xl p-3 sm:p-5 border transition w-full max-w-full overflow-x-hidden ${
      isRunning 
        ? 'bg-gradient-to-r from-[#0E1A1A] to-[#121B28] border-emerald-500/40 shadow-lg shadow-emerald-950/20' 
        : 'bg-[#151922] border-[#232936]'
    }`}>
      {/* Header & Status */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#232936]/60 pb-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <div className={`p-1.5 rounded-lg border ${
              isRunning ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-blue-600/20 text-blue-400 border-blue-500/30'
            }`}>
              <Zap className="w-5 h-5" />
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight flex items-center gap-2 flex-wrap">
              DAILY MARKET OPEN AUTO-TRADE ENGINE
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                isRunning 
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse' 
                  : isLossLimitBreached
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                  : !isLossConfigured
                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              }`}>
                {isRunning 
                  ? `🟢 ACTIVE & TRADING (${secondsUntilNextScan}s)` 
                  : isLossLimitBreached 
                  ? '⛔ LOSS LIMIT REACHED' 
                  : !isLossConfigured
                  ? '⚠️ SET LOSS LIMIT TO START'
                  : 'READY TO START (09:15 AM)'}
              </span>
            </h2>
          </div>

          <p className="text-xs text-gray-400 leading-relaxed max-w-2xl">
            Click this button at <strong>09:15 AM market open</strong>. The engine scans tracked NSE equities, evaluates AI confluence, strictly respects your acceptable loss amount, and manages trades automatically.
          </p>

          <div className="flex items-center gap-3 text-[11px] text-gray-500 pt-0.5 flex-wrap">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Max Risk Cap: 0.5%/trade
            </span>
            <span>&bull;</span>
            <span>Slots: {openPositionsCount} / {maxPositions} Open</span>
            <span>&bull;</span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-blue-400" /> Optimal Trigger: 09:15 AM - 09:30 AM
            </span>
          </div>
        </div>

        {/* Start / Pause Button - Requires user to set loss amount to start */}
        <div className="shrink-0 self-start lg:self-auto w-full sm:w-auto">
          <button
            onClick={handleToggleAutoTrade}
            disabled={(!isLossConfigured && !isRunning) || isTriggering || !isCircuitBreakerSafe || isLossLimitBreached}
            className={`w-full sm:w-auto px-6 py-3.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition shadow-lg ${
              isLossLimitBreached
                ? 'bg-rose-900/60 text-rose-300 border border-rose-700 cursor-not-allowed'
                : isRunning
                ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/20'
                : !isLossConfigured
                ? 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-amber-500/50 cursor-pointer'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
            } disabled:opacity-60 disabled:cursor-not-allowed`}
          >
            {isTriggering ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Scanning Market & Sizing Orders...</span>
              </>
            ) : isLossLimitBreached ? (
              <>
                <ShieldAlert className="w-4 h-4" />
                <span>Daily Loss Limit Hit (-₹{effectiveLossAmountInRupees.toLocaleString('en-IN')})</span>
              </>
            ) : isRunning ? (
              <>
                <Pause className="w-4 h-4" />
                <span>Pause Auto-Trading</span>
              </>
            ) : !isLossConfigured ? (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>SET LOSS AMOUNT TO START</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-white" />
                <span>START AUTO-TRADE (MAX LOSS: ₹{effectiveLossAmountInRupees.toLocaleString('en-IN')})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* DAILY ACCEPTABLE LOSS CONFIGURATION (SEEN AS ZERO ON OPENING) */}
      <div className="mt-4 pt-1 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* Box 1: Acceptable Loss Input (User sets loss amount before starting trade) */}
        <div className="p-3.5 rounded-xl bg-[#0E121A] border border-[#232936] space-y-2 lg:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              MAX ACCEPTABLE LOSS FOR TODAY (SET TO START TRADE)
            </span>
            {/* Unit Switcher */}
            <div className="flex items-center bg-[#151922] border border-[#232936] rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setLossUnit('INR')}
                className={`px-2 py-0.5 rounded font-semibold transition ${
                  lossUnit === 'INR' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                } disabled:opacity-50`}
              >
                ₹ Rupees
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => setLossUnit('PCT')}
                className={`px-2 py-0.5 rounded font-semibold transition ${
                  lossUnit === 'PCT' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
                } disabled:opacity-50`}
              >
                % Capital
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            {/* Numeric Input - Starts at 0 at opening */}
            <div className="relative flex-1">
              <span className="absolute left-3 top-2.5 text-xs font-bold text-gray-500 font-mono">
                {lossUnit === 'INR' ? '₹' : '%'}
              </span>
              <input
                type="number"
                disabled={isRunning}
                min={0}
                max={lossUnit === 'INR' ? 100000 : 10.0}
                step={lossUnit === 'INR' ? 500 : 0.1}
                value={lossUnit === 'INR' ? (maxLossAmount === 0 ? '' : maxLossAmount) : (customPct === 0 ? '' : customPct)}
                placeholder="0"
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  if (lossUnit === 'INR') {
                    handleSetMaxLoss(val);
                    if (totalCapital > 0 && onUpdateDailyLossLimitPct) {
                      onUpdateDailyLossLimitPct(Math.round((val / totalCapital) * 1000) / 10);
                    }
                  } else {
                    setCustomPct(val);
                    if (onUpdateDailyLossLimitPct) onUpdateDailyLossLimitPct(val);
                  }
                }}
                className={`w-full bg-[#151922] border rounded-lg pl-7 pr-3 py-2 text-white font-mono text-xs font-bold outline-none transition ${
                  isRunning 
                    ? 'opacity-60 cursor-not-allowed border-[#232936]' 
                    : !isLossConfigured
                    ? 'border-amber-500/50 focus:border-amber-400 shadow-sm shadow-amber-500/10'
                    : 'border-[#232936] focus:border-emerald-500'
                }`}
              />
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {lossUnit === 'INR' ? (
                <>
                  {[200, 500, 1000, 2000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleSetMaxLoss(amt)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition border ${
                        maxLossAmount === amt
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-[#151922] text-gray-400 border-[#232936] hover:text-white'
                      } disabled:opacity-50`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {[0.5, 1.0, 1.5, 2.0].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setCustomPct(pct)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition border ${
                        customPct === pct
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-[#151922] text-gray-400 border-[#232936] hover:text-white'
                      } disabled:opacity-50`}
                    >
                      {pct}%
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Daily Profit Target Configuration Row */}
          <div className="pt-2 border-t border-[#1C2230] space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                DAILY PROFIT GOAL (AUTO-LOCK GAINS)
              </span>
              <span className="text-[10px] font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                1:{(profitTargetAmount / (effectiveLossAmountInRupees || 1)).toFixed(1)} R:R Ratio
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-gray-500 font-mono">₹</span>
                <input
                  type="number"
                  disabled={isRunning}
                  min={100}
                  step={100}
                  value={profitTargetAmount === 0 ? '' : profitTargetAmount}
                  placeholder="1000"
                  onChange={(e) => handleSetProfitTarget(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#151922] border border-[#232936] focus:border-emerald-500 rounded-lg pl-7 pr-3 py-2 text-white font-mono text-xs font-bold outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[300, 500, 1000, 2000, 5000].map((tgt) => (
                  <button
                    key={tgt}
                    type="button"
                    disabled={isRunning}
                    onClick={() => handleSetProfitTarget(tgt)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition border ${
                      profitTargetAmount === tgt
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#151922] text-gray-400 border-[#232936] hover:text-white'
                    } disabled:opacity-50`}
                  >
                    +₹{tgt.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-gray-400 leading-tight">
              🎯 <strong>Greed Protection:</strong> When session profit touches <strong className="text-emerald-400 font-mono">+₹{profitTargetAmount.toLocaleString('en-IN')}</strong>, the AI will lock in gains and halt trading for the day.
            </p>
          </div>

          {/* Box 3: Max Capital Allocated to Stocks (Reserve remaining cash for F&O) */}
          <div className="pt-3 border-t border-[#1E2430] space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
                💰 MAX CAPITAL FOR STOCKS (₹) — LEAVE REST FOR F&amp;O
              </span>
              <span className="text-[10px] font-mono text-blue-300 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                {maxStockCapital > 0 ? `Capped at ₹${maxStockCapital.toLocaleString('en-IN')}` : 'Full Demat Balance'}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-gray-500 font-mono">₹</span>
                <input
                  type="number"
                  disabled={isRunning}
                  min={0}
                  step={1000}
                  value={maxStockCapital === 0 ? '' : maxStockCapital}
                  placeholder="0 = Full Balance"
                  onChange={(e) => handleSetMaxStockCapital(parseFloat(e.target.value) || 0)}
                  className="w-full bg-[#151922] border border-[#232936] focus:border-blue-500 rounded-lg pl-7 pr-3 py-2 text-white font-mono text-xs font-bold outline-none disabled:opacity-60"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[5000, 10000, 15000, 20000].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    disabled={isRunning}
                    onClick={() => handleSetMaxStockCapital(cap)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition border ${
                      maxStockCapital === cap
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                        : 'bg-[#151922] text-gray-400 border-[#232936] hover:text-white'
                    } disabled:opacity-50`}
                  >
                    ₹{(cap / 1000).toFixed(0)}k
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-gray-400 leading-tight">
            {isRunning ? (
              <span className="flex items-center gap-1 text-emerald-400">
                <Lock className="w-3 h-3" />
                Loss limit locked at <strong>-₹{effectiveLossAmountInRupees.toLocaleString('en-IN')}</strong> & Profit goal at <strong>+₹{profitTargetAmount.toLocaleString('en-IN')}</strong> during active auto-trade session.
              </span>
            ) : !isLossConfigured ? (
              <span className="text-amber-400 font-semibold">
                👉 Enter the maximum loss amount in ₹ you can accept today (or tap a preset above) to enable auto-trading.
              </span>
            ) : (
              <span>
                🛡️ <strong>Safety Guarantee:</strong> If total loss reaches{' '}
                <span className="text-amber-400 font-bold font-mono">
                  -₹{effectiveLossAmountInRupees.toLocaleString('en-IN')}
                </span>{' '}
                today, the engine will halt immediately and cancel further automatic entries.
              </span>
            )}
          </p>
        </div>

        {/* Box 2: Live Day Loss vs Budget Status */}
        <div className="p-3.5 rounded-xl bg-[#0E121A] border border-[#232936] flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-gray-400">
            <span>SESSION P&L & BUDGET</span>
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
              isProfitTargetReached
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse'
                : isLossLimitBreached 
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' 
                : !isLossConfigured
                ? 'bg-gray-800 text-gray-400 border-gray-700'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
            }`}>
              {isProfitTargetReached ? '🏆 TARGET HIT' : isLossLimitBreached ? 'BREACHED' : !isLossConfigured ? 'NOT SET (₹0)' : 'SAFE'}
            </span>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-gray-400 text-xs">Current Session P&L:</span>
              <span className={`font-mono text-sm font-bold ${
                todayRealizedPnl > 0 ? 'text-emerald-400' : todayRealizedPnl < 0 ? 'text-rose-400' : 'text-gray-300'
              }`}>
                {todayRealizedPnl >= 0 ? '+' : ''}₹{todayRealizedPnl.toFixed(2)}
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-gray-400 text-xs">Remaining Loss Buffer:</span>
              <span className="font-mono text-xs font-bold text-amber-400">
                {isLossConfigured ? `₹${remainingLossBuffer.toLocaleString('en-IN')}` : '₹0 (Set limit to start)'}
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-1 text-[11px]">
              <span className="text-gray-400">Goal Target:</span>
              <span className="font-mono font-bold text-emerald-400">+₹{profitTargetAmount.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
            <div 
              className={`h-full transition-all duration-300 ${
                isProfitTargetReached ? 'bg-emerald-400' : isLossLimitBreached ? 'bg-rose-500' : currentDrawdown > 0 ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{
                width: todayRealizedPnl > 0 && profitTargetAmount > 0
                  ? `${Math.min(100, Math.round((todayRealizedPnl / profitTargetAmount) * 100))}%`
                  : effectiveLossAmountInRupees > 0 
                  ? `${Math.min(100, Math.round((currentDrawdown / effectiveLossAmountInRupees) * 100))}%`
                  : '0%'
              }}
            />
          </div>
        </div>
      </div>

      {/* Execution Feedback Banner */}
      {lastMessage && (
        <div className={`mt-3.5 p-2.5 rounded-lg text-xs font-medium border flex items-center gap-2 ${
          lastExecutedCount > 0 
            ? 'bg-emerald-950/30 text-emerald-300 border-emerald-800/40' 
            : isLossLimitBreached
            ? 'bg-rose-950/30 text-rose-300 border-rose-800/40'
            : 'bg-[#0E121A] text-gray-300 border-[#232936]'
        }`}>
          {isLossLimitBreached ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          )}
          <span>{lastMessage}</span>
        </div>
      )}

      {/* AI Live Analysis Grid & Direct Chart Button */}
      <div className="mt-4 pt-3.5 border-t border-[#232936] flex flex-col space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
            <Cpu className="w-4 h-4 text-purple-400" />
            <span>AI LIVE SCAN CONSOLE</span>
            <span className="text-[10px] text-gray-500 font-normal">
              ({evaluations.length > 0 ? `${evaluations.length} setups evaluated` : 'Scanning top NSE equities'})
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToChart && onNavigateToChart()}
            className="flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 border border-blue-500/30 text-xs font-semibold transition"
          >
            <span>Open AI Chart Analyser</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {evaluations.length > 0 ? (
          <div className="space-y-2">
            {openPositionsCount >= maxPositions && (
              <div className="p-2 rounded-lg bg-amber-950/30 border border-amber-800/40 text-[11px] text-amber-300 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <strong>Max Position Limit (3/3 active):</strong> Capital protection active. Additional setups (even with 80+ score) will not execute until an existing position is closed.
                </span>
                <span className="text-amber-400 font-mono text-[10px] shrink-0">Slots: 3/3 Full</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {evaluations.map((ev: any, idx: number) => {
                const isHigh = ev.score >= 80;
                const status = ev.status || (ev.signal === 'BUY' || ev.signal === 'SELL' ? 'PENDING' : 'WAIT');
                const reason = ev.reason || '';

                return (
                  <div
                    key={idx}
                    onClick={() => onNavigateToChart && onNavigateToChart(ev.symbol)}
                    className="p-2.5 rounded-lg bg-[#0E121A] border border-[#232936] hover:border-blue-500/40 cursor-pointer transition flex flex-col justify-between group space-y-1.5"
                    title={reason ? `${ev.symbol}: ${reason}` : undefined}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>{ev.symbol}</span>
                      <span className={`text-[10px] font-mono px-1 py-0.2 rounded ${
                        isHigh ? 'bg-emerald-500/20 text-emerald-400 font-bold' : 'bg-gray-800 text-gray-400'
                      }`}>
                        {ev.score}/100
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-bold flex items-center gap-0.5 ${
                        ev.signal === 'BUY' ? 'text-emerald-400' : ev.signal === 'SELL' ? 'text-rose-400' : 'text-gray-400'
                      }`}>
                        {ev.signal === 'BUY' ? <TrendingUp className="w-3 h-3" /> : ev.signal === 'SELL' ? <TrendingDown className="w-3 h-3" /> : null}
                        {ev.signal}
                      </span>
                      <span className="text-[10px] text-blue-400 group-hover:underline">Chart ↗</span>
                    </div>

                    {/* Status & Reason Badge */}
                    <div className="pt-1 border-t border-[#1C2230]">
                      {status === 'EXECUTED' ? (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold flex items-center justify-center gap-1" title={reason}>
                          🟢 {ev.is_live ? 'LIVE' : 'ENTERED'} {ev.quantity ? `(${ev.quantity})` : ''}
                        </span>
                      ) : status === 'ALREADY_OPEN' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 font-medium flex items-center justify-center truncate" title={reason}>
                          📌 ALREADY OPEN
                        </span>
                      ) : status === 'BROKER_REJECTED' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold flex items-center justify-center truncate" title={reason}>
                          ⚠️ BROKER REJECTED
                        </span>
                      ) : status === 'SLOTS_FULL' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium flex items-center justify-center truncate" title={reason}>
                          ⏸️ SLOTS FULL (3/3)
                        </span>
                      ) : status === 'BUYING_POWER_EXCEEDED' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium flex items-center justify-center truncate" title={reason}>
                          ⚠️ MARGIN NEEDED
                        </span>
                      ) : status === 'RISK_LIMIT_EXCEEDED' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium flex items-center justify-center truncate" title={reason}>
                          ⚠️ RISK &gt; BUFFER
                        </span>
                      ) : status === 'REJECTED' || status === 'ERROR' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium flex items-center justify-center truncate" title={reason}>
                          ⛔ {status}
                        </span>
                      ) : status === 'WATCHLIST' ? (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-gray-800 text-gray-400 font-medium flex items-center justify-center truncate" title={reason}>
                          👁️ SCORE &lt; 70
                        </span>
                      ) : (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-gray-800/80 text-gray-500 font-medium flex items-center justify-center truncate" title={reason}>
                          ⏳ NO SETUP
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-gray-400">
            Tap <strong>"Open AI Chart Analyser"</strong> to view real-time TradingView charts, AI indicators (EMA, RSI, MACD), and Gemini signal evaluations.
          </p>
        )}
      </div>
    </div>
  );
};
