import React from 'react';
import { 
  ShieldAlert, 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  CheckCircle, 
  Lock, 
  Cpu, 
  Target, 
  ArrowRight,
  Flame,
  Scale
} from 'lucide-react';
import type { PaperPosition, AISignalEvaluation } from '../../types';

interface DailyRiskProfitEngineProps {
  totalCapital: number;
  availableBalance: number;
  paperPositions: PaperPosition[];
  todayRealizedPnl: number;
  dailyLossLimitPct: number;
  onUpdateDailyLossLimitPct: (val: number) => void;
  riskPerTradePct: number;
  onUpdateRiskPerTradePct: (val: number) => void;
  profitTargetPct: number;
  onUpdateProfitTargetPct: (val: number) => void;
  selectedSymbol: string;
  aiSignal: AISignalEvaluation | null;
  onTakeTrade: () => void;
  isTradeExecutable: boolean;
  onNavigateToChart: (symbol: string) => void;
}

export const DailyRiskProfitEngineCard: React.FC<DailyRiskProfitEngineProps> = ({
  totalCapital,
  availableBalance,
  paperPositions,
  todayRealizedPnl,
  dailyLossLimitPct,
  onUpdateDailyLossLimitPct,
  riskPerTradePct,
  onUpdateRiskPerTradePct,
  profitTargetPct,
  onUpdateProfitTargetPct,
  selectedSymbol,
  aiSignal,
  onTakeTrade,
  isTradeExecutable,
  onNavigateToChart
}) => {
  // Calculations
  const maxDailyLossAmount = (totalCapital * dailyLossLimitPct) / 100;
  const riskPerTradeAmount = (totalCapital * riskPerTradePct) / 100;
  const dailyProfitTargetAmount = (totalCapital * profitTargetPct) / 100;

  // Open Positions Downside Exposure (Worst-Case SL Hits)
  const openPositionsDownside = paperPositions.map(pos => {
    const isBuy = pos.direction === 'BUY';
    const riskPerShare = isBuy ? Math.max(0, pos.entry_price - pos.stop_loss) : Math.max(0, pos.stop_loss - pos.entry_price);
    const totalRisk = riskPerShare * pos.quantity;
    return {
      symbol: pos.symbol,
      direction: pos.direction,
      quantity: pos.quantity,
      entry: pos.entry_price,
      stopLoss: pos.stop_loss,
      totalRisk,
      pctOfCapital: (totalRisk / totalCapital) * 100
    };
  });
  const totalDownsideAtRisk = openPositionsDownside.reduce((acc, curr) => acc + curr.totalRisk, 0);
  const totalDownsidePct = (totalDownsideAtRisk / totalCapital) * 100;

  // Open Positions Upside Potential (Best-Case Target Hits)
  const openPositionsUpside = paperPositions.map(pos => {
    const isBuy = pos.direction === 'BUY';
    const rewardPerShare = isBuy ? Math.max(0, pos.target - pos.entry_price) : Math.max(0, pos.entry_price - pos.target);
    const totalReward = rewardPerShare * pos.quantity;
    return {
      symbol: pos.symbol,
      direction: pos.direction,
      quantity: pos.quantity,
      entry: pos.entry_price,
      target: pos.target,
      totalReward,
      pctOfCapital: (totalReward / totalCapital) * 100
    };
  });
  const totalUpsidePotential = openPositionsUpside.reduce((acc, curr) => acc + curr.totalReward, 0);
  const totalUpsidePct = (totalUpsidePotential / totalCapital) * 100;

  const currentLossSoFar = todayRealizedPnl < 0 ? Math.abs(todayRealizedPnl) : 0;
  const remainingLossBudget = Math.max(0, maxDailyLossAmount - currentLossSoFar);

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-3 sm:p-5 space-y-4 sm:space-y-6 w-full max-w-full overflow-x-hidden">
      {/* Header and Interactive Risk Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 border-b border-[#232936] pb-3 sm:pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-1.5 sm:p-2 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/20 shrink-0">
              <Scale className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight flex items-center gap-1.5 sm:gap-2 flex-wrap">
                DAILY RISK & PROFIT SCENARIO ENGINE
                <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  REAL-TIME SIMULATION
                </span>
                <span className="text-[9px] sm:text-[10px] font-mono text-gray-400 bg-gray-800/60 px-1.5 py-0.5 rounded">
                  Available Buffer: ₹{availableBalance.toLocaleString('en-IN')}
                </span>
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-400">
                Transparent mathematical breakdown of how loss and profit can materialize in today's session
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Parameter Adjusters */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Daily Max Loss Selector */}
          <div className="bg-[#0E121A] border border-[#232936] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <span className="text-gray-400 font-medium">Daily Max Loss:</span>
            {[1.0, 1.5, 2.0, 2.5].map((pct) => (
              <button
                key={pct}
                onClick={() => onUpdateDailyLossLimitPct(pct)}
                className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-bold transition ${
                  dailyLossLimitPct === pct
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white bg-[#151922]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          {/* Risk Per Trade Selector */}
          <div className="bg-[#0E121A] border border-[#232936] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <span className="text-gray-400 font-medium">Risk/Trade:</span>
            {[0.25, 0.5, 1.0].map((pct) => (
              <button
                key={pct}
                onClick={() => onUpdateRiskPerTradePct(pct)}
                className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-bold transition ${
                  riskPerTradePct === pct
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white bg-[#151922]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          {/* Daily Target Profit Selector */}
          <div className="bg-[#0E121A] border border-[#232936] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            <span className="text-gray-400 font-medium">Daily Target:</span>
            {[2.0, 3.0, 4.0].map((pct) => (
              <button
                key={pct}
                onClick={() => onUpdateProfitTargetPct(pct)}
                className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-bold transition ${
                  profitTargetPct === pct
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white bg-[#151922]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Grid: HOW LOSS CAN OCCUR vs HOW PROFIT CAN OCCUR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 w-full max-w-full">
        
        {/* LEFT COLUMN: HOW LOSS CAN OCCUR TODAY */}
        <div className="bg-[#0E121A] border border-rose-900/30 rounded-xl p-3 sm:p-4 space-y-3 sm:space-y-4 w-full max-w-full overflow-x-hidden">
          <div className="flex items-center justify-between border-b border-rose-950/50 pb-2.5 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400 shrink-0" />
              <h3 className="text-xs sm:text-sm font-bold text-rose-400 tracking-wide">
                HOW LOSS CAN OCCUR TODAY
              </h3>
            </div>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20 shrink-0">
              Max Cap: -₹{maxDailyLossAmount.toLocaleString('en-IN')} (-{dailyLossLimitPct}%)
            </span>
          </div>

          {/* Key Metric Highlights */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#151922] p-2.5 rounded-lg border border-[#232936]">
              <span className="text-gray-400">Open Positions Downside Risk:</span>
              <div className="text-base font-bold font-mono text-rose-400 mt-0.5">
                -₹{totalDownsideAtRisk.toFixed(2)}
              </div>
              <span className="text-[11px] text-gray-500">
                {totalDownsidePct.toFixed(2)}% of capital if all stops hit
              </span>
            </div>

            <div className="bg-[#151922] p-2.5 rounded-lg border border-[#232936]">
              <span className="text-gray-400">Remaining Loss Budget Today:</span>
              <div className="text-base font-bold font-mono text-amber-400 mt-0.5">
                ₹{remainingLossBudget.toFixed(2)}
              </div>
              <span className="text-[11px] text-gray-500">
                Circuit breaker triggers at ₹{maxDailyLossAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Loss Scenarios & Triggers */}
          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-lg bg-rose-950/20 border border-rose-900/30 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                <span>1. Stop-Loss Trigger on Active Positions</span>
              </div>
              <p className="text-gray-300 text-[11px] pl-5 leading-relaxed">
                {paperPositions.length > 0 ? (
                  <span>
                    If open positions hit stop-loss ({paperPositions.map(p => `${p.symbol} @ ₹${p.stop_loss}`).join(', ')}), 
                    the maximum loss is strictly capped at <strong className="text-rose-400">₹{totalDownsideAtRisk.toFixed(2)}</strong>.
                  </span>
                ) : (
                  <span>No active positions currently exposed. A new trade with {riskPerTradePct}% risk will risk exactly <strong className="text-rose-400">₹{riskPerTradeAmount.toLocaleString('en-IN')}</strong>.</span>
                )}
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#151922] border border-[#232936] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-gray-200">
                <Lock className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                <span>2. Automated Circuit Breaker Lockout</span>
              </div>
              <p className="text-gray-400 text-[11px] pl-5 leading-relaxed">
                If cumulative realized losses reach <strong className="text-gray-200">₹{maxDailyLossAmount.toLocaleString('en-IN')} ({dailyLossLimitPct}%)</strong>, 
                the trading terminal immediately disables buy/sell order placement for the rest of the day to protect your capital.
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#151922] border border-[#232936] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-gray-200">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                <span>3. Invalidation & High Volatility Events</span>
              </div>
              <p className="text-gray-400 text-[11px] pl-5 leading-relaxed">
                Losses can occur if NIFTY 50 breaks major 15-minute support, or if India VIX spikes above 18, causing rapid spread expansion and slippage.
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: HOW PROFIT CAN OCCUR TODAY */}
        <div className="bg-[#0E121A] border border-emerald-900/30 rounded-xl p-3 sm:p-4 space-y-3 sm:space-y-4 w-full max-w-full overflow-x-hidden">
          <div className="flex items-center justify-between border-b border-emerald-950/50 pb-2.5 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 shrink-0" />
              <h3 className="text-xs sm:text-sm font-bold text-emerald-400 tracking-wide">
                HOW PROFIT CAN OCCUR TODAY
              </h3>
            </div>
            <span className="text-[10px] sm:text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 shrink-0">
              Target Goal: +₹{dailyProfitTargetAmount.toLocaleString('en-IN')} (+{profitTargetPct}%)
            </span>
          </div>

          {/* Key Metric Highlights */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#151922] p-2.5 rounded-lg border border-[#232936]">
              <span className="text-gray-400">Open Positions Target Potential:</span>
              <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
                +₹{totalUpsidePotential.toFixed(2)}
              </div>
              <span className="text-[11px] text-gray-500">
                +{totalUpsidePct.toFixed(2)}% of capital if all targets hit
              </span>
            </div>

            <div className="bg-[#151922] p-2.5 rounded-lg border border-[#232936]">
              <span className="text-gray-400">Today's Realized Profit:</span>
              <div className={`text-base font-bold font-mono mt-0.5 ${todayRealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {todayRealizedPnl >= 0 ? '+' : ''}₹{todayRealizedPnl.toFixed(2)}
              </div>
              <span className="text-[11px] text-gray-500">
                Booked into available balance
              </span>
            </div>
          </div>

          {/* Profit Scenarios & Mechanisms */}
          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-lg bg-emerald-950/20 border border-emerald-900/30 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <Target className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                <span>1. Asymmetric 1:2+ Risk-to-Reward Execution</span>
              </div>
              <p className="text-gray-300 text-[11px] pl-5 leading-relaxed">
                Every trade is vetted to have at least double the reward relative to risk. Risking <strong className="text-gray-100">₹{riskPerTradeAmount.toLocaleString('en-IN')}</strong> yields a target profit of <strong className="text-emerald-400">+₹{(riskPerTradeAmount * 2.2).toLocaleString('en-IN')}</strong>. Even a 50% win rate yields consistent daily profit.
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#151922] border border-[#232936] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-gray-200">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                <span>2. Dynamic Trailing Stop Profit Locking</span>
              </div>
              <p className="text-gray-400 text-[11px] pl-5 leading-relaxed">
                When a trade reaches 1:1.5 Risk:Reward in floating profit, the engine automatically ratchets the stop-loss to entry price (breakeven), guaranteeing that winning trades cannot turn into a loss.
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#151922] border border-[#232936] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-gray-200">
                <Flame className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                <span>3. Daily Profit Objective Discipline</span>
              </div>
              <p className="text-gray-400 text-[11px] pl-5 leading-relaxed">
                When today's profit reaches the <strong className="text-gray-200">₹{dailyProfitTargetAmount.toLocaleString('en-IN')} ({profitTargetPct}%)</strong> goal, sizing automatically switches to conservative mode to safeguard achieved daily gains.
              </p>
            </div>
          </div>
        </div>

      </div>

      {/* GEMINI AI CHART ANALYSIS & ONE-CLICK TAKE TRADE BAR */}
      <div className="bg-[#0E121A] border border-blue-900/30 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Gemini Chart Analysis for {selectedSymbol}:
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                aiSignal?.signal === 'BUY'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : aiSignal?.signal === 'SELL'
                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
              }`}>
                {aiSignal?.signal || 'WAIT'} ({aiSignal?.setup_quality_score || 0}/100)
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              {aiSignal?.reasons?.[0] || 'Analyzing candlestick graph & momentum confluence'} | Risk:Reward 1:{aiSignal?.risk_reward_ratio || 2.0}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigateToChart(selectedSymbol)}
            className="px-3 py-2 rounded-lg bg-[#151922] hover:bg-[#1D222D] border border-[#232936] text-xs font-semibold text-gray-300 flex items-center gap-1.5 transition"
          >
            Open Chart <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onTakeTrade}
            disabled={!isTradeExecutable}
            className={`px-4 py-2 rounded-lg text-xs font-bold shadow-lg transition flex items-center gap-2 ${
              isTradeExecutable
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
                : 'bg-gray-800 text-gray-500 cursor-not-allowed opacity-60'
            }`}
          >
            <Cpu className="w-4 h-4" />
            Take Trade ({aiSignal?.signal === 'BUY' ? 'BUY' : aiSignal?.signal === 'SELL' ? 'SELL' : 'SETUP PENDING'})
          </button>
        </div>
      </div>
    </div>
  );
};
