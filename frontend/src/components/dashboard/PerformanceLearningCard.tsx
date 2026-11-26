import React from 'react';
import type { AIHistoricalLearningReport } from '../../types';
import { Brain, TrendingUp, Compass, Award, Lightbulb } from 'lucide-react';

interface PerformanceLearningCardProps {
  report: AIHistoricalLearningReport;
}

export const PerformanceLearningCard: React.FC<PerformanceLearningCardProps> = ({ report }) => {
  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-indigo-600/20 text-indigo-400 p-1.5 rounded-lg border border-indigo-500/30">
            <Brain className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
              AI PERFORMANCE LEARNING SYSTEM
              <span className="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded">
                CONTINUOUS FEEDBACK
              </span>
            </h2>
            <p className="text-[11px] text-gray-400">
              Evaluates historical setups & regime outcomes without altering live risk parameters
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">System Health Score:</span>
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            {report.overall_health_score} / 100
          </span>
        </div>
      </div>

      {/* Top Insights Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <Award className="w-3.5 h-3.5 text-amber-400" /> Top Performing Strategy
          </div>
          <div className="font-mono font-bold text-sm text-white">{report.top_performing_strategy}</div>
          <p className="text-[11px] text-gray-500">Highest risk-adjusted Sharpe ratio across evaluated market regimes.</p>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <Compass className="w-3.5 h-3.5 text-emerald-400" /> Optimal Market Regime
          </div>
          <div className="font-mono font-bold text-sm text-emerald-400">{report.most_profitable_regime}</div>
          <p className="text-[11px] text-gray-500">Highest probability trend continuation with minimal drawdown.</p>
        </div>
      </div>

      {/* Key Diagnostic Findings & Adaptive Recommendations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-2">
          <span className="font-semibold text-gray-300 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-blue-400" /> Historical Performance Diagnoses:
          </span>
          <ul className="list-disc pl-4 space-y-1 text-gray-400 text-[11px] leading-relaxed">
            {report.key_findings.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-2">
          <span className="font-semibold text-gray-300 flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5 text-amber-400" /> AI Adaptive Recommendations:
          </span>
          <ul className="list-disc pl-4 space-y-1 text-gray-400 text-[11px] leading-relaxed">
            {report.adaptive_recommendations.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
