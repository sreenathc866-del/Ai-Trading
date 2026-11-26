import React, { useState } from 'react';
import type { ExecutionMode, PendingTradeApproval } from '../../types';
import { Sliders, ShieldCheck, CheckCircle2, XCircle, AlertTriangle, Play, Lock } from 'lucide-react';

interface TradingModeSelectorCardProps {
  currentMode: ExecutionMode;
  onSelectMode: (mode: ExecutionMode) => void;
  pendingApprovals: PendingTradeApproval[];
  onConfirmApproval: (signalId: string, approved: boolean) => void;
}

export const TradingModeSelectorCard: React.FC<TradingModeSelectorCardProps> = ({
  currentMode,
  onSelectMode,
  pendingApprovals,
  onConfirmApproval
}) => {
  const [showAutoModal, setShowAutoModal] = useState(false);
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);

  const handleModeChange = (mode: ExecutionMode) => {
    if (mode === "AUTOMATIC") {
      setShowAutoModal(true);
    } else {
      onSelectMode(mode);
    }
  };

  const handleActivateAutomatic = () => {
    if (disclaimerAccepted) {
      onSelectMode("AUTOMATIC");
      setShowAutoModal(false);
    }
  };

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-purple-600/20 text-purple-400 p-1.5 rounded-lg border border-purple-500/30">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
              TRADING EXECUTION MODES
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                currentMode === 'AUTOMATIC' 
                  ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  : currentMode === 'APPROVAL'
                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                  : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
              }`}>
                MODE: {currentMode}
              </span>
            </h2>
            <p className="text-[11px] text-gray-400">Strict safety controls &bull; Automatic mode disabled by default</p>
          </div>
        </div>
      </div>

      {/* 3 Modes Switcher Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Mode 1 */}
        <button
          onClick={() => handleModeChange("MANUAL")}
          className={`p-3.5 rounded-xl border text-left transition ${
            currentMode === "MANUAL"
              ? "bg-blue-600/10 border-blue-500/40 shadow-lg shadow-blue-500/10"
              : "bg-[#0E121A] border-[#232936] hover:border-gray-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs text-white">Mode 1: MANUAL</span>
            {currentMode === "MANUAL" && <CheckCircle2 className="w-4 h-4 text-blue-400" />}
          </div>
          <p className="text-[11px] text-gray-400 mt-1 leading-normal">
            AI provides signals & sizing; trader executes all orders manually on their broker terminal.
          </p>
        </button>

        {/* Mode 2 */}
        <button
          onClick={() => handleModeChange("APPROVAL")}
          className={`p-3.5 rounded-xl border text-left transition ${
            currentMode === "APPROVAL"
              ? "bg-amber-600/10 border-amber-500/40 shadow-lg shadow-amber-500/10"
              : "bg-[#0E121A] border-[#232936] hover:border-gray-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs text-amber-400">Mode 2: APPROVAL</span>
            {currentMode === "APPROVAL" && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
          </div>
          <p className="text-[11px] text-gray-400 mt-1 leading-normal">
            AI generates verified setups; requires 1-click confirmation modal before routing to broker.
          </p>
        </button>

        {/* Mode 3 */}
        <button
          onClick={() => handleModeChange("AUTOMATIC")}
          className={`p-3.5 rounded-xl border text-left transition ${
            currentMode === "AUTOMATIC"
              ? "bg-rose-600/10 border-rose-500/40 shadow-lg shadow-rose-500/10"
              : "bg-[#0E121A] border-[#232936] hover:border-gray-700"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs text-rose-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" /> Mode 3: AUTOMATIC
            </span>
            {currentMode === "AUTOMATIC" && <ShieldCheck className="w-4 h-4 text-rose-400" />}
          </div>
          <p className="text-[11px] text-gray-400 mt-1 leading-normal">
            Automated execution of setups meeting score &ge; 80, capped at conservative capital limits.
          </p>
        </button>
      </div>

      {/* Mode 2 Pending Approvals Queue */}
      {currentMode === "APPROVAL" && pendingApprovals.length > 0 && (
        <div className="p-3.5 rounded-lg bg-amber-950/20 border border-amber-800/40 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> PENDING TRADER APPROVAL
            </span>
            <span className="text-[11px] text-gray-400">1-Click Execution Safeguard</span>
          </div>

          {pendingApprovals.map((appr) => (
            <div key={appr.signal_id} className="p-3 rounded bg-[#0E121A] border border-[#232936] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <span>{appr.symbol}</span>
                  <span className={`px-1.5 py-0.2 rounded text-[10px] ${appr.direction === 'BUY' ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'}`}>
                    {appr.direction}
                  </span>
                  <span className="text-gray-400">({appr.quantity} shares @ ₹{appr.entry_price})</span>
                </div>
                <div className="text-[11px] text-gray-400 font-mono">
                  SL: ₹{appr.stop_loss} &bull; Target: ₹{appr.target}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onConfirmApproval(appr.signal_id, true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition shadow-lg shadow-emerald-600/20"
                >
                  <Play className="w-3 h-3" /> Approve & Execute
                </button>
                <button
                  onClick={() => onConfirmApproval(appr.signal_id, false)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white text-xs font-medium transition"
                >
                  <XCircle className="w-3 h-3" /> Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Automatic Mode Regulatory Disclaimer Modal */}
      {showAutoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#151922] border border-[#232936] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-base">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              SEBI & Algorithmic Risk Disclaimer
            </div>

            <div className="p-3.5 rounded-lg bg-[#0E121A] border border-[#232936] text-xs text-gray-300 space-y-2 leading-relaxed max-h-48 overflow-y-auto">
              <p>
                <strong>1. No Guaranteed Returns:</strong> The platform and AI models never guarantee profits, zero losses, or 90% accuracy.
              </p>
              <p>
                <strong>2. Automated Order Placement:</strong> In Mode 3 (Automatic), orders will route directly to your broker API when quality score &ge; 80 is met.
              </p>
              <p>
                <strong>3. Capital Protection:</strong> Sizing will be constrained strictly to your 0.5% risk rule and initial allocation cap (₹1,00,000 max).
              </p>
              <p>
                <strong>4. Emergency Stop:</strong> You may hit the Emergency Kill Switch at any moment to halt execution.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={disclaimerAccepted}
                onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                className="w-4 h-4 rounded border-gray-700 text-blue-600 focus:ring-0"
              />
              <span>I have read and accept all algorithmic trading risks and conditions.</span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#232936]">
              <button
                onClick={() => setShowAutoModal(false)}
                className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleActivateAutomatic}
                disabled={!disclaimerAccepted}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition shadow-lg shadow-rose-600/20"
              >
                Activate Automatic Mode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
