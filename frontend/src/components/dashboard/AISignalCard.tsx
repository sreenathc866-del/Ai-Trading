import React from 'react';
import type { AISignalEvaluation } from '../../types';
import { Cpu, Target, ShieldCheck, AlertOctagon, TrendingUp, TrendingDown, Clock } from 'lucide-react';

interface AISignalCardProps {
  signal: AISignalEvaluation | null;
  onExecute?: () => void;
  canExecute?: boolean;
}

export const AISignalCard: React.FC<AISignalCardProps> = ({ signal, onExecute, canExecute = true }) => {
  if (!signal) {
    return (
      <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 flex items-center justify-center text-gray-500 text-xs">
        No active signal evaluated for this instrument
      </div>
    );
  }

  const isBuy = signal.signal === "BUY";
  const isSell = signal.signal === "SELL";
  const isActionable = isBuy || isSell;

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-purple-600/20 text-purple-400 p-1.5 rounded-lg border border-purple-500/30">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
              AI SIGNAL EVALUATION
              <span className="text-[10px] font-normal text-gray-400 bg-gray-800 px-2 py-0.5 rounded">
                {signal.ai_provider.toUpperCase()}
              </span>
            </h2>
          </div>
        </div>

        {/* Quality Score Badge */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">Setup Quality:</span>
          <span className={`text-xs font-bold px-2 py-0.5 rounded ${
            signal.setup_quality_score >= 80 
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
              : signal.setup_quality_score >= 70
              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
          }`}>
            {signal.setup_quality_score} / 100
          </span>
        </div>
      </div>

      {/* Signal Verdict Banner */}
      <div className={`p-3.5 rounded-lg border flex items-center justify-between ${
        isBuy 
          ? 'bg-emerald-950/20 border-emerald-800/40 text-emerald-400' 
          : isSell
          ? 'bg-rose-950/20 border-rose-800/40 text-rose-400'
          : 'bg-gray-900 border-gray-800 text-gray-300'
      }`}>
        <div className="flex items-center gap-2.5">
          {isBuy ? <TrendingUp className="w-5 h-5 text-emerald-400" /> : isSell ? <TrendingDown className="w-5 h-5 text-rose-400" /> : <Clock className="w-5 h-5 text-gray-400" />}
          <div>
            <span className="font-extrabold text-base tracking-wide">{signal.signal}</span>
            <span className="text-xs text-gray-400 ml-2 font-mono">({signal.action})</span>
            <div className="text-[11px] text-gray-400">Regime: {signal.market_condition}</div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs text-gray-400">Target Risk:Reward</div>
          <div className="font-mono font-bold text-sm text-white">1 : {signal.risk_reward_ratio}</div>
          {isActionable && onExecute && (
            <button
              onClick={onExecute}
              disabled={!canExecute}
              className="mt-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs shadow-lg shadow-emerald-600/20 transition"
            >
              Simulate Paper Order
            </button>
          )}
        </div>
      </div>

      {/* Parameters Matrix */}
      {isActionable && (
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <span className="text-gray-400">Planned Entry</span>
            <div className="mt-1 font-mono font-bold text-white text-sm">
              ₹{signal.entry_price.toFixed(2)}
            </div>
          </div>

          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <div className="flex items-center gap-1 text-gray-400">
              <ShieldCheck className="w-3.5 h-3.5 text-rose-400" /> Stop-Loss
            </div>
            <div className="mt-1 font-mono font-bold text-rose-400 text-sm">
              ₹{signal.stop_loss.toFixed(2)}
            </div>
          </div>

          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <div className="flex items-center gap-1 text-gray-400">
              <Target className="w-3.5 h-3.5 text-emerald-400" /> Target
            </div>
            <div className="mt-1 font-mono font-bold text-emerald-400 text-sm">
              ₹{signal.target.toFixed(2)}
            </div>
          </div>
        </div>
      )}

      {/* Reasoning & Invalidation Conditions */}
      <div className="space-y-3 text-xs">
        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <span className="text-gray-400 font-semibold">AI Decision Rationale:</span>
          <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
            {signal.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-amber-900/30 space-y-1">
          <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
            <AlertOctagon className="w-3.5 h-3.5" /> Setup Invalidation Rules:
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
            {signal.invalidation_conditions.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
