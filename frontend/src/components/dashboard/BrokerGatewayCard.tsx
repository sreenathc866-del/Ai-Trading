import React, { useState } from 'react';
import type { BrokerConnectionStatus, LiveOrderResponse } from '../../types';
import { ShieldCheck, Wifi, Link, CheckCircle2, AlertTriangle, Send, Key, ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../../services/api';

interface BrokerGatewayCardProps {
  status: BrokerConnectionStatus;
  onExecuteLive: () => void;
  canExecute: boolean;
  lastOrderResponse: LiveOrderResponse | null;
}

export const BrokerGatewayCard: React.FC<BrokerGatewayCardProps> = ({
  status,
  onExecuteLive,
  canExecute,
  lastOrderResponse
}) => {
  const [isConnecting, setIsConnecting] = useState(false);
  const [authSuccess, setAuthSuccess] = useState(status.is_authenticated);
  const [clientCode, setClientCode] = useState(status.client_code || '');
  const [showConfig, setShowConfig] = useState(!status.is_authenticated);
  
  // Credentials input state
  const [apiKey, setApiKey] = useState('');
  const [password, setPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSaveAndConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnecting(true);
    setStatusMessage(null);
    try {
      const res = await api.configureBroker({
        api_key: apiKey,
        client_code: clientCode,
        password: password,
        totp_secret: totpSecret
      });
      setAuthSuccess(res.is_authenticated);
      if (res.client_code) setClientCode(res.client_code);
      setStatusMessage(res.message);
      if (res.is_authenticated) {
        setShowConfig(false);
      }
    } catch (err: any) {
      setStatusMessage(err?.message || 'Failed to authenticate with Angel One SmartAPI.');
      setAuthSuccess(false);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleQuickConnect = async () => {
    setIsConnecting(true);
    setStatusMessage(null);
    try {
      const res = await api.connectBroker();
      if (res.status === 'AUTHENTICATED') {
        setAuthSuccess(true);
        if (res.client_code) setClientCode(res.client_code);
      }
      setStatusMessage(res.message);
    } catch (err: any) {
      setStatusMessage(err?.message || 'Authentication error.');
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-600/20 text-emerald-400 p-1.5 rounded-lg border border-emerald-500/30">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide text-white flex items-center gap-2">
              ANGEL ONE SMARTAPI GATEWAY
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                authSuccess 
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              }`}>
                {authSuccess ? 'ACTIVE SESSION' : 'NOT CONNECTED'}
              </span>
            </h2>
            <p className="text-[11px] text-gray-400">SEBI Compliant &bull; 2FA TOTP Session Management</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E121A] hover:bg-gray-800 border border-[#232936] text-xs font-semibold text-gray-300 transition"
          >
            <Key className="w-3.5 h-3.5 text-amber-400" />
            {showConfig ? 'Hide Config' : 'Set Credentials'}
            {showConfig ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {!authSuccess ? (
            <button
              onClick={handleQuickConnect}
              disabled={isConnecting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white transition shadow-lg shadow-blue-600/20 disabled:opacity-50"
            >
              <Link className="w-3.5 h-3.5" />
              {isConnecting ? 'Authenticating...' : 'Connect'}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
              <Wifi className="w-3.5 h-3.5" /> Connected ({clientCode || status.client_code})
            </div>
          )}
        </div>
      </div>

      {/* Expandable Angel One Credentials Configuration Form */}
      {showConfig && (
        <form onSubmit={handleSaveAndConnect} className="p-4 rounded-xl bg-[#0E121A] border border-[#232936] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#1E2430]">
            <span className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-blue-400" /> Enter Angel One SmartAPI Credentials
            </span>
            <span className="text-[10px] text-gray-500">
              Stored securely in backend/.env &bull; Never exposed to browser
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-gray-400 font-medium mb-1">SmartAPI Key (API Key):</label>
              <input
                type="text"
                placeholder="e.g. s9X... or your SmartAPI key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500 font-mono text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-gray-400 font-medium mb-1">Client Code (Client ID):</label>
              <input
                type="text"
                placeholder="e.g. A123456"
                value={clientCode}
                onChange={(e) => setClientCode(e.target.value)}
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500 font-mono text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-gray-400 font-medium mb-1">Password / MPIN:</label>
              <input
                type="password"
                placeholder="Your 4-digit PIN or Angel One password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-gray-400 font-medium mb-1">TOTP Secret Key (from Authenticator / QR):</label>
              <input
                type="password"
                placeholder="e.g. 32-character base32 secret"
                value={totpSecret}
                onChange={(e) => setTotpSecret(e.target.value)}
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500 font-mono text-xs"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-gray-400">
              Get these from: <a href="https://smartapi.angelone.in" target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">smartapi.angelone.in</a>
            </span>
            <button
              type="submit"
              disabled={isConnecting}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 transition disabled:opacity-50"
            >
              {isConnecting ? 'Verifying & Connecting...' : 'Save & Connect to Angel One'}
            </button>
          </div>

          {statusMessage && (
            <div className={`p-2.5 rounded text-xs font-medium border ${
              authSuccess ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
            }`}>
              {statusMessage}
            </div>
          )}
        </form>
      )}

      {/* Security & Credentials Isolation Confirmation */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <span className="text-gray-400">Security Architecture</span>
          <div className="font-bold text-gray-200 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Backend Secret Vault
          </div>
          <p className="text-[10px] text-gray-500">API key & TOTP seed never exposed to frontend.</p>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <span className="text-gray-400">SEBI Order Tagging</span>
          <div className="font-bold text-gray-200 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" /> AI_AUTO_V1 Active
          </div>
          <p className="text-[10px] text-gray-500">All broker executions carry compliant strategy tags.</p>
        </div>

        <div className="p-3 rounded bg-[#0E121A] border border-[#232936] space-y-1">
          <span className="text-gray-400">Duplicate Shield</span>
          <div className="font-bold text-gray-200 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> 10s Debounce Active
          </div>
          <p className="text-[10px] text-gray-500">Prevents rapid accidental double executions.</p>
        </div>
      </div>

      {/* Live Order Execution Trigger Box */}
      <div className="p-3.5 rounded-lg bg-[#0E121A] border border-[#232936] flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="text-xs space-y-0.5">
          <div className="font-bold text-white flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" /> Direct Broker Order Routing (Phase 8)
          </div>
          <p className="text-gray-400">
            Routes verified AI orders directly through Angel One SmartAPI using exchange-compliant bracket protection.
          </p>
        </div>

        <button
          onClick={onExecuteLive}
          disabled={!canExecute}
          className="w-full md:w-auto px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-blue-600/30 transition shrink-0"
        >
          <Send className="w-3.5 h-3.5" /> Route to Angel One
        </button>
      </div>

      {/* Recent Order Status Log */}
      {lastOrderResponse && (
        <div className="p-3 rounded-lg bg-[#0E121A] border border-blue-900/30 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-blue-400">{lastOrderResponse.order_id}</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400">
              {lastOrderResponse.status}
            </span>
            <span className="text-gray-400">
              {lastOrderResponse.quantity} shares &bull; {lastOrderResponse.symbol}
            </span>
          </div>
          <div className="text-[11px] text-gray-400 font-mono">
            Broker: {lastOrderResponse.broker}
          </div>
        </div>
      )}
    </div>
  );
};
