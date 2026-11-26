import React from 'react';
import type { PositionSizingResult } from '../../types';
import { Calculator, ShieldAlert, DollarSign, PieChart, Scale } from 'lucide-react';

interface PositionSizingCardProps {
  sizing: PositionSizingResult | null;
  totalCapital: number;
}

export const PositionSizingCard: React.FC<PositionSizingCardProps> = ({ sizing, totalCapital }) => {
  if (!sizing) {
    return (
      <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 flex items-center justify-center text-gray-500 text-xs">
        Select a trade signal to preview position sizing calculations
      </div>
    );
  }

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Card Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-600/20 text-emerald-400 p-1.5 rounded-lg border border-emerald-500/30">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white">
              CAPITAL-PROTECTED POSITION SIZING
            </h2>
            <p className="text-[11px] text-gray-400">Strict 0.5% max capital risk rule</p>
          </div>
        </div>

        <div className="text-right">
          <span className="text-[11px] text-gray-400">Fixed Portfolio Risk:</span>
          <div className="font-mono font-bold text-xs text-emerald-400">
            0.5% (₹{(totalCapital * 0.005).toLocaleString('en-IN')})
          </div>
        </div>
      </div>

      {/* Sizing Status Banner */}
      {!sizing.is_valid ? (
        <div className="p-3 rounded-lg bg-rose-950/20 border border-rose-800/40 text-rose-400 text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{sizing.rejection_reason || "Trade rejected by Risk Engine"}</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <span className="text-gray-400">Calculated Quantity</span>
            <div className="mt-1 font-mono font-extrabold text-blue-400 text-base">
              {sizing.quantity.toLocaleString('en-IN')} Units
            </div>
            <span className="text-[10px] text-gray-500">Risk-adjusted shares</span>
          </div>

          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <div className="flex items-center gap-1 text-gray-400">
              <Scale className="w-3.5 h-3.5 text-amber-400" /> Risk Per Unit
            </div>
            <div className="mt-1 font-mono font-bold text-amber-400 text-base">
              ₹{sizing.risk_per_unit.toFixed(2)}
            </div>
            <span className="text-[10px] text-gray-500">|Entry - StopLoss|</span>
          </div>

          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <div className="flex items-center gap-1 text-gray-400">
              <DollarSign className="w-3.5 h-3.5 text-rose-400" /> Max Risk Amount
            </div>
            <div className="mt-1 font-mono font-bold text-rose-400 text-base">
              ₹{sizing.max_acceptable_risk.toLocaleString('en-IN')}
            </div>
            <span className="text-[10px] text-gray-500">Exact 0.5% cap</span>
          </div>

          <div className="p-2.5 rounded bg-[#0E121A] border border-[#232936]">
            <div className="flex items-center gap-1 text-gray-400">
              <PieChart className="w-3.5 h-3.5 text-purple-400" /> Total Exposure
            </div>
            <div className="mt-1 font-mono font-bold text-purple-400 text-base">
              ₹{sizing.total_exposure.toLocaleString('en-IN')}
            </div>
            <span className="text-[10px] text-gray-500">Qty × Entry Price</span>
          </div>
        </div>
      )}

      {/* Safety Matrix Explanation */}
      <div className="p-3 rounded bg-[#0E121A] border border-[#232936] text-[11px] text-gray-400 space-y-1">
        <div className="font-semibold text-gray-300">Position Sizing Verification:</div>
        <div>
          Formula: <span className="font-mono text-gray-200">Quantity = (Capital × 0.5%) ÷ Risk Per Share</span>
        </div>
        <div>
          If price triggers Stop-Loss (₹{sizing.stop_loss.toFixed(2)}), the maximum loss is locked to exactly <span className="font-bold text-rose-400">₹{sizing.max_acceptable_risk.toLocaleString('en-IN')}</span>, safeguarding 99.5% of your portfolio capital.
        </div>
      </div>
    </div>
  );
};
