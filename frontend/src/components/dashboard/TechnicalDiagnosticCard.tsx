import React from 'react';
import type { TechnicalAnalysisResponse } from '../../types';
import { Layers, Shield, Zap } from 'lucide-react';

interface TechnicalDiagnosticCardProps {
  analysis: TechnicalAnalysisResponse | null;
}

export const TechnicalDiagnosticCard: React.FC<TechnicalDiagnosticCardProps> = ({ analysis }) => {
  if (!analysis) {
    return (
      <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 flex items-center justify-center text-gray-500 text-xs">
        Select an instrument to inspect technical diagnostics
      </div>
    );
  }

  const { indicators, market_structure, support_resistance, candlestick_patterns, technical_reasons, alignment_score } = analysis;

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-400" />
          <h2 className="text-sm font-semibold tracking-wide">TECHNICAL DIAGNOSTIC ENGINE</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">Alignment Score:</span>
          <span className={`text-xs font-bold px-2 py-0.5 rounded ${
            alignment_score >= 65 ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
            alignment_score <= 35 ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
            'bg-gray-500/10 text-gray-300 border border-gray-500/20'
          }`}>
            {alignment_score} / 100
          </span>
        </div>
      </div>

      {/* Grid of Indicator Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400">RSI (14)</span>
          <div className="mt-1 font-mono font-bold text-white flex items-center justify-between">
            <span>{indicators.rsi}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded ${
              indicators.rsi > 70 ? 'text-rose-400 bg-rose-500/10' :
              indicators.rsi < 30 ? 'text-emerald-400 bg-emerald-500/10' :
              'text-gray-400'
            }`}>
              {indicators.rsi > 70 ? 'Overbought' : indicators.rsi < 30 ? 'Oversold' : 'Neutral'}
            </span>
          </div>
        </div>

        <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400">EMA 20 / 50</span>
          <div className="mt-1 font-mono font-medium text-white">
            ₹{indicators.ema_20} / ₹{indicators.ema_50}
          </div>
        </div>

        <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400">ATR (14 Volatility)</span>
          <div className="mt-1 font-mono font-medium text-amber-400">
            ₹{indicators.atr}
          </div>
        </div>

        <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400">Session VWAP</span>
          <div className="mt-1 font-mono font-medium text-blue-400">
            ₹{indicators.vwap}
          </div>
        </div>
      </div>

      {/* Support & Resistance Levels and Structure */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1.5">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <Shield className="w-3.5 h-3.5 text-emerald-400" /> Key Support Zones
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {support_resistance.support_levels.map((s, idx) => (
              <span key={idx} className="font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded">
                ₹{Number(s).toFixed(2)}
              </span>
            ))}
          </div>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1.5">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <Zap className="w-3.5 h-3.5 text-rose-400" /> Key Resistance Zones
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {support_resistance.resistance_levels.map((r, idx) => (
              <span key={idx} className="font-mono bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded">
                ₹{Number(r).toFixed(2)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Candlestick & Structural Reasons */}
      <div className="p-3 rounded bg-[#0E121A] border border-[#232936] text-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-gray-400 font-medium">Market Structure:</span>
          <span className="font-bold text-gray-200">{market_structure.market_structure}</span>
        </div>

        {candlestick_patterns.length > 0 && (
          <div className="pt-1 flex flex-wrap gap-1.5">
            {candlestick_patterns.map((p, idx) => (
              <span key={idx} className="text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
                {p.pattern} ({p.strength})
              </span>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-[#1C2330] space-y-1">
          <span className="text-gray-400 font-medium">Active Strategy Confirmations:</span>
          <ul className="list-disc pl-4 space-y-0.5 text-gray-300">
            {technical_reasons.map((r, idx) => (
              <li key={idx}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
