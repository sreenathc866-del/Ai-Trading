import React, { useState } from 'react';
import { 
  Wallet, 
  ArrowUpRight, 
  ArrowDownLeft, 
  RefreshCw, 
  ExternalLink, 
  Info, 
  Key, 
  CheckCircle2, 
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Zap
} from 'lucide-react';
import { api } from '../../services/api';

interface DematFundsProps {
  funds: {
    is_live: boolean;
    client_code: string;
    available_cash: number;
    net_balance: number;
    collateral: number;
    m2m_unrealized: number;
    m2m_realized: number;
    utilised_margin: number;
    source: string;
    message: string;
  };
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export const DematFundsCard: React.FC<DematFundsProps> = ({
  funds,
  onRefresh,
  isRefreshing = false
}) => {
  const STORAGE_KEY = 'angel_one_saved_credentials';
  const [showConnectForm, setShowConnectForm] = useState(!funds.is_live);
  const [clientCode, setClientCode] = useState(funds.client_code && funds.client_code !== 'NOT_LINKED' ? funds.client_code : '');
  const [apiKey, setApiKey] = useState('');
  const [password, setPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [connectMessage, setConnectMessage] = useState<string | null>(null);
  const [connectSuccess, setConnectSuccess] = useState<boolean | null>(null);

  // 1. Restore saved credentials from localStorage on mount & auto-connect if disconnected
  React.useEffect(() => {
    try {
      const savedStr = localStorage.getItem(STORAGE_KEY);
      if (savedStr) {
        const saved = JSON.parse(savedStr);
        if (saved.client_code && !clientCode) setClientCode(saved.client_code);
        if (saved.api_key && !apiKey) setApiKey(saved.api_key);
        if (saved.password && !password) setPassword(saved.password);
        if (saved.totp_secret && !totpSecret) setTotpSecret(saved.totp_secret);

        // If backend session expired or instance restarted, silently auto-authenticate in background
        if (!funds.is_live && saved.client_code && saved.api_key && saved.password && saved.totp_secret) {
          api.configureBroker({
            client_code: saved.client_code,
            api_key: saved.api_key,
            password: saved.password,
            totp_secret: saved.totp_secret
          }).then(res => {
            if (res.is_authenticated) {
              setShowConnectForm(false);
              onRefresh();
            }
          }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn("Failed to read saved Angel One credentials:", e);
    }
  }, [funds.is_live]);

  React.useEffect(() => {
    if (funds.is_live && funds.client_code && funds.client_code !== 'NOT_LINKED') {
      setShowConnectForm(false);
    }
  }, [funds.is_live, funds.client_code]);

  const handleLinkDematAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setConnectMessage(null);
    setConnectSuccess(null);
    try {
      const creds = {
        client_code: clientCode.trim(),
        api_key: apiKey.trim(),
        password: password.trim(),
        totp_secret: totpSecret.trim()
      };
      const res = await api.configureBroker(creds);
      setConnectSuccess(res.is_authenticated);
      setConnectMessage(res.message);
      if (res.is_authenticated) {
        // Persist credentials locally so page refreshes and server reboots maintain login
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
        } catch (_) {}
        setShowConnectForm(false);
      }
      onRefresh();
    } catch (err: any) {
      setConnectSuccess(false);
      setConnectMessage(err?.message || 'Failed to authenticate Angel One credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isLinked = funds.is_live && funds.client_code && funds.client_code !== 'NOT_LINKED';

  return (
    <div className="bg-[#151922] border border-[#232936] rounded-xl p-3 sm:p-5 space-y-4 shadow-sm w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/20 flex-shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                ANGEL ONE DEMAT ACCOUNT BALANCE
              </h2>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                isLinked
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
              }`}>
                {isLinked ? 'LIVE RMS SYNC' : 'NOT LINKED'}
              </span>
              <span className="text-[10px] font-mono text-gray-400 bg-gray-800/60 px-2 py-0.5 rounded">
                {isLinked ? `Client: ${funds.client_code}` : 'No Demat Linked'}
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              {isLinked 
                ? 'Direct live balance & margin limits synchronized with Angel One RMS' 
                : 'Connect your Angel One credentials below to view your real account balance'
              }
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            onClick={() => setShowConnectForm(!showConnectForm)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E121A] hover:bg-gray-800 border border-[#232936] text-xs font-semibold text-gray-300 transition"
          >
            <Key className="w-3.5 h-3.5 text-amber-400" />
            <span>{isLinked ? 'Manage Credentials' : 'Link Angel One Account'}</span>
            {showConnectForm ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
          </button>

          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E121A] hover:bg-gray-800 border border-[#232936] text-xs font-semibold text-gray-300 transition disabled:opacity-50"
            title="Refresh funds directly from Angel One RMS"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-400' : 'text-gray-400'}`} />
            <span className="hidden xs:inline">Refresh</span>
          </button>

          <a
            href="https://trade.angelone.in/funds"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-bold transition"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Add Funds</span>
            <ExternalLink className="w-3 h-3 ml-0.5 opacity-60" />
          </a>

          <a
            href="https://trade.angelone.in/funds/withdraw"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 text-xs font-semibold transition"
          >
            <ArrowDownLeft className="w-3.5 h-3.5 text-amber-400" />
            <span>Withdraw</span>
            <ExternalLink className="w-3 h-3 ml-0.5 opacity-60" />
          </a>
        </div>
      </div>

      {/* Inline Demat Account Link Form */}
      {showConnectForm && (
        <form onSubmit={handleLinkDematAccount} className="p-4 rounded-xl bg-[#0E121A] border border-blue-500/20 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-blue-400" />
              CONNECT REAL ANGEL ONE DEMAT ACCOUNT
            </h3>
            <span className="text-[10px] text-gray-400">Credentials saved securely in local backend</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-gray-400 text-[11px] block mb-1">Client Code / ID *</label>
              <input
                type="text"
                value={clientCode}
                onChange={(e) => setClientCode(e.target.value.toUpperCase())}
                placeholder="e.g. S123456"
                required
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="text-gray-400 text-[11px] block mb-1">SmartAPI Key *</label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="From smartapi.angelbroking.com"
                required
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="text-gray-400 text-[11px] block mb-1">MPIN / Password *</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Account MPIN / Password"
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="text-gray-400 text-[11px] block mb-1">TOTP Secret Key</label>
              <input
                type="password"
                value={totpSecret}
                onChange={(e) => setTotpSecret(e.target.value)}
                placeholder="Authenticator TOTP secret key"
                className="w-full bg-[#151922] border border-[#232936] rounded-lg px-3 py-2 text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-gray-500">
              Need API credentials? Create an app for free at{' '}
              <a href="https://smartapi.angelbroking.com" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">
                smartapi.angelbroking.com
              </a>
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  setConnectMessage(null);
                  try {
                    // 1. Try local saved credentials first if inputs or localStorage are populated
                    let savedCreds: any = null;
                    try {
                      const str = localStorage.getItem(STORAGE_KEY);
                      if (str) savedCreds = JSON.parse(str);
                    } catch (_) {}

                    const cCode = clientCode.trim() || savedCreds?.client_code;
                    const aKey = apiKey.trim() || savedCreds?.api_key;
                    const pwd = password.trim() || savedCreds?.password;
                    const tSecret = totpSecret.trim() || savedCreds?.totp_secret;

                    if (cCode && aKey && pwd && tSecret) {
                      const res = await api.configureBroker({
                        client_code: cCode,
                        api_key: aKey,
                        password: pwd,
                        totp_secret: tSecret
                      });
                      if (res.is_authenticated) {
                        setConnectSuccess(true);
                        setConnectMessage("Demat session connected successfully!");
                        setShowConnectForm(false);
                        onRefresh();
                        return;
                      }
                    }

                    // 2. Fallback to server-side stored environment credentials
                    const res = await api.connectBroker();
                    if (res.status === 'AUTHENTICATED') {
                      setConnectSuccess(true);
                      setConnectMessage("Demat session connected successfully!");
                      setShowConnectForm(false);
                      onRefresh();
                    } else {
                      setConnectSuccess(false);
                      setConnectMessage(res.message || "Failed to authenticate. Please check Client ID, MPIN & TOTP.");
                    }
                  } catch (err: any) {
                    setConnectSuccess(false);
                    setConnectMessage(err?.message || "Failed to connect to Angel One.");
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 border border-emerald-500/30 text-xs font-bold transition disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" />
                Auto-Connect Saved Credentials
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white transition disabled:opacity-50 shadow-md shadow-blue-600/30"
              >
                <Key className="w-3.5 h-3.5" />
                {isSubmitting ? 'Verifying with Angel One...' : 'Authenticate & Link Demat'}
              </button>
            </div>
          </div>

          {connectMessage && (
            <div className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              connectSuccess 
                ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300' 
                : 'bg-rose-950/30 border-rose-800 text-rose-300'
            }`}>
              {connectSuccess ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
              <span>{connectMessage}</span>
            </div>
          )}
        </form>
      )}

      {/* Funds Figures Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-lg bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400 font-medium">Total Net Balance:</span>
          <div className="mt-1 text-lg sm:text-xl font-bold font-mono text-white">
            {isLinked 
              ? `₹${funds.net_balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
              : '₹0.00'
            }
          </div>
          <span className="text-[10px] text-gray-500">
            {isLinked ? 'Live Demat equity value' : 'Link Angel One to load'}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400 font-medium">Available Cash Margin:</span>
          <div className={`mt-1 text-lg sm:text-xl font-bold font-mono ${isLinked ? 'text-emerald-400' : 'text-gray-400'}`}>
            {isLinked 
              ? `₹${funds.available_cash.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
              : '₹0.00'
            }
          </div>
          <span className="text-[10px] text-gray-500">
            {isLinked ? 'Available for trade execution' : 'Awaiting Demat login'}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400 font-medium">Utilised Margin in Trades:</span>
          <div className="mt-1 text-lg sm:text-xl font-bold font-mono text-amber-400">
            {isLinked 
              ? `₹${funds.utilised_margin.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
              : '₹0.00'
            }
          </div>
          <span className="text-[10px] text-gray-500">Blocked in open positions</span>
        </div>

        <div className="p-3 rounded-lg bg-[#0E121A] border border-[#232936]">
          <span className="text-gray-400 font-medium">Collateral / Holdings:</span>
          <div className="mt-1 text-lg sm:text-xl font-bold font-mono text-blue-400">
            {isLinked 
              ? `₹${funds.collateral.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` 
              : '₹0.00'
            }
          </div>
          <span className="text-[10px] text-gray-500">Stock pledge / margin benefit</span>
        </div>
      </div>

      {/* Reassurance Callout Note */}
      <div className="p-3 rounded-lg bg-blue-950/20 border border-blue-900/30 flex items-start gap-2.5 text-xs text-gray-300">
        <Info className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-[11px] leading-relaxed">
          <strong className="text-white">Note on Funds & Deposits: </strong> 
          Any money added via UPI, NetBanking, or NEFT in your official Angel One app reflects here automatically in real time through SmartAPI RMS. You do not need to deposit or withdraw inside this terminal. Your funds remain 100% safe and directly managed by your SEBI-registered broker.
        </div>
      </div>
    </div>
  );
};
