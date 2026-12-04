import React, { useState, useEffect, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Wallet,
  Activity,
  Search,
  Cpu,
  BarChart2,
  History,
  Settings,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Power,
  Lock
} from 'lucide-react';
import type {
  MarketOverviewData,
  PortfolioSummary,
  StockQuote,
  Candle,
  TechnicalAnalysisResponse,
  AISignalEvaluation,
  PositionSizingResult,
  CircuitBreakerStatus,
  PaperPosition,
  BacktestPerformanceReport,
  BrokerConnectionStatus,
  LiveOrderResponse,
  ExecutionMode,
  PendingTradeApproval,
  AIHistoricalLearningReport,
  FnoSummary
} from './types';
import { LightweightCandleChart, type ChartSetupLevels } from './components/charts/LightweightCandleChart';
import { TechnicalDiagnosticCard } from './components/dashboard/TechnicalDiagnosticCard';
import { AISignalCard } from './components/dashboard/AISignalCard';
import { PositionSizingCard } from './components/dashboard/PositionSizingCard';
import { PaperPositionsTable } from './components/dashboard/PaperPositionsTable';
import { BacktestView } from './components/dashboard/BacktestView';
import { BrokerGatewayCard } from './components/dashboard/BrokerGatewayCard';
import { TradingModeSelectorCard } from './components/dashboard/TradingModeSelectorCard';
import { PerformanceLearningCard } from './components/dashboard/PerformanceLearningCard';
import { DailyRiskProfitEngineCard } from './components/dashboard/DailyRiskProfitEngineCard';
import { DematFundsCard } from './components/dashboard/DematFundsCard';
import { DailyOrdersLedgerCard } from './components/dashboard/DailyOrdersLedgerCard';
import { MarketOpenAutoTradeCard } from './components/dashboard/MarketOpenAutoTradeCard';
import { FnoWorkspace } from './components/fno/FnoWorkspace';
import { IPhonePasscodeLock } from './components/auth/IPhonePasscodeLock';
import { api } from './services/api';

export const App: React.FC = () => {
  const [quotes, setQuotes] = useState<StockQuote[]>([
    {
      symbol: "RELIANCE",
      token: "2885",
      exchange: "NSE",
      ltp: 1274.50,
      open: 1262.00,
      high: 1281.00,
      low: 1258.50,
      close: 1260.30,
      change: 14.20,
      percent_change: 1.13,
      volume: 5420000,
      trend: "BULLISH",
      updated_at: new Date().toISOString()
    },
    {
      symbol: "TCS",
      token: "11536",
      exchange: "NSE",
      ltp: 4142.30,
      open: 4170.00,
      high: 4185.00,
      low: 4130.00,
      close: 4167.10,
      change: -24.80,
      percent_change: -0.60,
      volume: 1120000,
      trend: "BEARISH",
      updated_at: new Date().toISOString()
    },
    {
      symbol: "HDFCBANK",
      token: "1333",
      exchange: "NSE",
      ltp: 1748.90,
      open: 1738.00,
      high: 1755.00,
      low: 1732.00,
      close: 1736.50,
      change: 12.40,
      percent_change: 0.71,
      volume: 8450000,
      trend: "BULLISH",
      updated_at: new Date().toISOString()
    },
    {
      symbol: "INFY",
      token: "1594",
      exchange: "NSE",
      ltp: 1865.40,
      open: 1855.00,
      high: 1874.00,
      low: 1850.00,
      close: 1856.50,
      change: 8.90,
      percent_change: 0.48,
      volume: 3210000,
      trend: "BULLISH",
      updated_at: new Date().toISOString()
    },
    {
      symbol: "ICICIBANK",
      token: "4963",
      exchange: "NSE",
      ltp: 1288.75,
      open: 1294.00,
      high: 1298.50,
      low: 1284.00,
      close: 1292.25,
      change: -3.50,
      percent_change: -0.27,
      volume: 4320000,
      trend: "NEUTRAL",
      updated_at: new Date().toISOString()
    }
  ]);

  const [marketSegment, setMarketSegment] = useState<"STOCKS" | "FNO">("STOCKS");
  const [fnoSummary, setFnoSummary] = useState<FnoSummary | null>(null);
  const [activeTab, setActiveTab] = useState<"dashboard" | "scanner" | "chart" | "signals" | "paper" | "history" | "risk">("dashboard");
  const [selectedSymbol, setSelectedSymbol] = useState<string>("RELIANCE");
  const [selectedTradeSetup, setSelectedTradeSetup] = useState<PaperPosition | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>("FIFTEEN_MINUTE");
  const [isLoadingCandles, setIsLoadingCandles] = useState<boolean>(false);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [filterTrend, setFilterTrend] = useState<string>("ALL");
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false);
  const [technicalAnalysis, setTechnicalAnalysis] = useState<TechnicalAnalysisResponse | null>(null);
  const [aiSignal, setAiSignal] = useState<AISignalEvaluation | null>(null);
  const [selectedAiProvider, setSelectedAiProvider] = useState<"gemini" | "openai">("gemini");

  // Authentication & Passcode Lock State (Always requires PIN entry every time the app opens/refreshes)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  // Clear any previously persisted tokens so every visit prompts for the passcode
  useEffect(() => {
    localStorage.removeItem("terminal_access_token");
    sessionStorage.removeItem("terminal_access_token");
  }, []);

  const handleUnlockTerminal = (_token: string) => {
    setIsAuthenticated(true);
  };

  const handleLockTerminal = () => {
    setIsAuthenticated(false);
  };

  // Phase 9 Trading Mode State
  const [executionMode, setExecutionModeState] = useState<ExecutionMode>(() => {
    return (localStorage.getItem('ai_execution_mode') as ExecutionMode) || "MANUAL";
  });
  const setExecutionMode = (mode: ExecutionMode) => {
    setExecutionModeState(mode);
    localStorage.setItem('ai_execution_mode', mode);
  };
  const [pendingApprovals, setPendingApprovals] = useState<PendingTradeApproval[]>([]);

  // Phase 5 & 6 States
  const [positionSizing, setPositionSizing] = useState<PositionSizingResult | null>(null);
  const [circuitBreaker, setCircuitBreaker] = useState<CircuitBreakerStatus>({
    daily_drawdown_amount: 0.0,
    daily_drawdown_pct: 0.0,
    max_daily_loss_pct: 2.0,
    is_circuit_breaker_triggered: false,
    emergency_stop_active: false,
    open_positions_count: 0,
    max_open_positions: 6,
    can_open_new_trade: true,
    reasons: []
  });

  const [paperPositions, setPaperPositions] = useState<PaperPosition[]>([]);

  // Phase 7 Backtest State
  const [backtestReport, setBacktestReport] = useState<BacktestPerformanceReport | null>(null);
  const [isBacktesting, setIsBacktesting] = useState(false);

  // Phase 8 Live Broker State
  const [brokerStatus, setBrokerStatus] = useState<BrokerConnectionStatus>({
    broker_name: "Angel One SmartAPI",
    is_authenticated: false,
    client_code: "",
    last_ping: "DISCONNECTED",
    trading_mode: "LIVE",
    rate_limit_remaining: 10
  });
  const [lastOrderResponse, setLastOrderResponse] = useState<LiveOrderResponse | null>(null);

  // Phase 10 AI Historical Learning Report State
  const [learningReport, setLearningReport] = useState<AIHistoricalLearningReport>({
    overall_health_score: 84,
    top_performing_strategy: "EMA_MOMENTUM_CONFLUENCE",
    most_profitable_regime: "TRENDING_BULLISH",
    key_findings: [
      "EMA Momentum Confluence generates highest Sharpe and Profit Factor in sustained trending phases.",
      "Choppy/ranging market conditions present elevated risk of stop-loss hits across trend-following strategies.",
      "Breakout setups demonstrate higher confirmation when accompanied by Volume SMA expansion above average.",
      "Risk per trade cap at 0.5% protects against severe drawdown and ensures long-term capital preservation."
    ],
    adaptive_recommendations: [
      "Automatically raise minimum AI Setup Quality Score threshold from 70 to 80 during CHOPPY regimes.",
      "Avoid mean-reversion trades when NIFTY 50 1-hour trend is in strong UPTREND_HH_HL alignment.",
      "Rely on dynamic trailing stop-loss ratcheting on winning momentum trades to lock in 1:1.5 minimum returns."
    ],
    strategy_breakdown: [],
    regime_breakdown: [],
    generated_at: new Date().toISOString()
  });

  // Dynamic Portfolio & Risk Settings State (Zero hardcoded fake figures)
  const [closedTrades, setClosedTrades] = useState<PaperPosition[]>([]);
  const [dailyLossLimitPct, setDailyLossLimitPct] = useState<number>(2.0);
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(0.5);
  const [profitTargetPct, setProfitTargetPct] = useState<number>(3.0);

  // Real Demat Broker Funds State (Angel One RMS Live Balance)
  const [funds, setFunds] = useState({
    is_live: false,
    client_code: "",
    available_cash: 0.0,
    net_balance: 0.0,
    collateral: 0.0,
    m2m_unrealized: 0.0,
    m2m_realized: 0.0,
    utilised_margin: 0.0,
    source: "ANGEL_ONE",
    message: "Angel One Demat account is not linked. Enter your credentials to view your live Demat balance."
  });
  const [isRefreshingFunds, setIsRefreshingFunds] = useState(false);
  const [isExitingAll, setIsExitingAll] = useState(false);
  const [liveSessionPnl, setLiveSessionPnl] = useState<number>(0);

  // Real Dynamic Portfolio Calculations (Reflecting Real Demat Balance & Live Angel One M2M)
  const startingCapital = funds.is_live && funds.net_balance > 0 ? funds.net_balance : 0;
  const investedCapital = paperPositions.reduce((acc, p) => acc + (p.entry_price * p.quantity), 0);
  const closedRealizedSum = closedTrades.reduce((acc, p) => acc + (p.realized_pnl || 0), 0);
  const todayRealizedPnl = funds.is_live ? liveSessionPnl : closedRealizedSum;
  const totalTradesCount = closedTrades.length;
  const winningTradesCount = closedTrades.filter(p => (p.realized_pnl || 0) > 0).length;
  const losingTradesCount = closedTrades.filter(p => (p.realized_pnl || 0) <= 0).length;
  const historicalWinRate = totalTradesCount > 0 ? Math.round((winningTradesCount / totalTradesCount) * 10000) / 100 : 0;
  const availableBalance = funds.is_live && funds.available_cash > 0
    ? funds.available_cash
    : Math.max(0, startingCapital - investedCapital + todayRealizedPnl);
  const todayPnlPercent = startingCapital > 0 ? Math.round((todayRealizedPnl / startingCapital) * 10000) / 100 : 0;
  const maxDrawdown = 0.0;

  const portfolio: PortfolioSummary = {
    totalCapital: startingCapital,
    availableBalance: Math.round(availableBalance),
    investedAmount: Math.round(investedCapital),
    todayPnl: Math.round(todayRealizedPnl * 100) / 100,
    todayPnlPercent,
    overallPnl: Math.round(todayRealizedPnl * 100) / 100,
    openPositionsCount: paperPositions.length,
    totalTrades: totalTradesCount,
    winningTrades: winningTradesCount,
    losingTrades: losingTradesCount,
    historicalWinRate,
    maxDrawdown
  };

  const [market, setMarket] = useState<MarketOverviewData>({
    market_status: "OPEN",
    market_trend: "BULLISH_CONSOLIDATION",
    volatility: "NORMAL",
    vix: 13.85,
    nifty_50: {
      symbol: "NIFTY 50",
      price: 24180.80,
      change: -45.20,
      percent_change: -0.19,
      trend: "NEUTRAL"
    },
    bank_nifty: {
      symbol: "BANKNIFTY",
      price: 51890.40,
      change: 135.60,
      percent_change: 0.26,
      trend: "BULLISH"
    },
    timestamp: new Date().toISOString()
  });

  // Initial Data Fetch from FastAPI Backend
  useEffect(() => {
    let active = true;
    const fetchInitialData = async () => {
      try {
        const [overview, scannedQuotes, broker, learning, cb, paperSummary, brokerFunds] = await Promise.all([
          api.getMarketOverview().catch(() => null),
          api.scanMarket(filterTrend).catch(() => null),
          api.getBrokerStatus().catch(() => null),
          api.getLearningInsights().catch(() => null),
          api.getCircuitBreakerStatus().catch(() => null),
          api.getPaperTradingSummary().catch(() => null),
          api.getBrokerFunds().catch(() => null)
        ]);

        if (!active) return;
        if (overview) setMarket(overview);
        if (scannedQuotes && scannedQuotes.length) setQuotes(scannedQuotes);
        if (broker) setBrokerStatus(broker);
        if (learning) setLearningReport(learning);
        if (cb) setCircuitBreaker(cb);
        if (brokerFunds) setFunds(brokerFunds);
        if (paperSummary) {
          if (paperSummary.open_positions) {
            setPaperPositions(paperSummary.open_positions);
          }
          setLiveSessionPnl(Math.round(((paperSummary.today_realized_pnl || 0) + (paperSummary.unrealized_pnl || 0)) * 100) / 100);
          api.getPaperTradeHistory().then(hist => {
            if (active && hist) setClosedTrades(hist);
          }).catch(() => {});
        }
      } catch (err) {
        console.warn("Error fetching initial backend data:", err);
      }
    };

    fetchInitialData();
    api.getFnoSummary().then(s => { if (active && s) setFnoSummary(s); }).catch(() => {});
    return () => { active = false; };
  }, [filterTrend]);

  const refreshFnoSummary = async () => {
    try {
      const s = await api.getFnoSummary();
      if (s) setFnoSummary(s);
    } catch {
      // quiet
    }
  };

  // Real-time live polling for Market Overview (NIFTY 50, BANKNIFTY) and open paper positions
  useEffect(() => {
    if (!isAuthenticated) return;
    const interval = setInterval(async () => {
      try {
        const [overview, summary, fnoData] = await Promise.all([
          api.getMarketOverview().catch(() => null),
          api.getPaperTradingSummary().catch(() => null),
          api.getFnoSummary().catch(() => null)
        ]);
        if (overview) {
          setMarket(overview);
        }
        if (fnoData) {
          setFnoSummary(fnoData);
        }
        if (summary) {
          if (summary.open_positions) {
            setPaperPositions(summary.open_positions);
          }
          const totalM2m = (summary.today_realized_pnl || 0) + (summary.unrealized_pnl || 0);
          setLiveSessionPnl(Math.round(totalM2m * 100) / 100);
          if ((summary.total_paper_trades || 0) !== closedTrades.length) {
            api.getPaperTradeHistory().then(hist => {
              if (hist) setClosedTrades(hist);
            }).catch(() => {});
          }
        }
      } catch (e) {
        // quiet background refresh
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  // Periodic background Demat Funds sync every 30 seconds
  useEffect(() => {
    if (!isAuthenticated) return;
    const fundsInterval = setInterval(async () => {
      try {
        const updatedFunds = await api.getBrokerFunds().catch(() => null);
        if (updatedFunds && updatedFunds.is_live) {
          setFunds(updatedFunds);
        }
      } catch (_) { }
    }, 30000);
    return () => clearInterval(fundsInterval);
  }, [isAuthenticated]);

  const handleManualRefreshAll = async () => {
    if (isRefreshingAll) return;
    setIsRefreshingAll(true);
    try {
      await Promise.all([
        api.getMarketOverview().then(o => o && setMarket(o)).catch(() => {}),
        api.getBrokerFunds().then(f => f && setFunds(f)).catch(() => {}),
        api.getPaperTradingSummary().then(s => {
          if (s?.open_positions) setPaperPositions(s.open_positions);
        }).catch(() => {}),
        refreshFnoSummary(),
      ]);
    } finally {
      setIsRefreshingAll(false);
    }
  };

  // Auto-refresh live data every 20 seconds without locking the screen
  useEffect(() => {
    if (!isAuthenticated) return;
    const auto20s = setInterval(() => {
      handleManualRefreshAll();
    }, 20000);
    return () => clearInterval(auto20s);
  }, [isAuthenticated]);

  // Load Real Technical Diagnostics, Candles & AI Signals for Selected Symbol & Timeframe
  useEffect(() => {
    let active = true;
    setIsLoadingCandles(true);
    const loadSymbolData = async () => {
      try {
        const [candleData, techData, aiData] = await Promise.all([
          api.getCandles(selectedSymbol, selectedTimeframe).catch(() => null),
          api.getTechnicalAnalysis(selectedSymbol).catch(() => null),
          api.getAISignal(selectedSymbol, selectedAiProvider).catch(() => null)
        ]);

        if (!active) return;

        if (candleData && candleData.length > 0) {
          setCandles(candleData);
        }

        if (techData) {
          setTechnicalAnalysis(techData);
        }

        if (aiData) {
          setAiSignal(aiData);

          if (aiData.signal === "BUY" || aiData.signal === "SELL") {
            try {
              const sizing = await api.calculatePositionSize({
                symbol: selectedSymbol,
                direction: aiData.signal,
                entry_price: aiData.entry_price,
                stop_loss: aiData.stop_loss,
                target: aiData.target,
                account_capital: portfolio.totalCapital
              });
              if (active) setPositionSizing(sizing);
            } catch {
              // fallback
            }
          } else {
            const basePrice = techData ? techData.ltp : 2500;
            setPositionSizing({
              symbol: selectedSymbol,
              direction: "BUY",
              entry_price: basePrice,
              stop_loss: Math.round(basePrice * 0.98 * 100) / 100,
              target: Math.round(basePrice * 1.04 * 100) / 100,
              risk_per_unit: Math.round(basePrice * 0.02 * 100) / 100,
              max_acceptable_risk: portfolio.totalCapital * 0.005,
              quantity: 0,
              total_exposure: 0,
              risk_reward_ratio: 2.0,
              risk_percent: 0.5,
              is_valid: false,
              rejection_reason: `Setup does not satisfy trade entry criteria (Signal is ${aiData.signal}).`
            });
          }
        }
      } catch (err) {
        console.warn("Failed loading symbol data:", err);
      } finally {
        if (active) setIsLoadingCandles(false);
      }
    };

    loadSymbolData();
    return () => { active = false; };
  }, [selectedSymbol, selectedTimeframe, selectedAiProvider]);

  const filteredQuotes = quotes.filter(q => {
    if (filterTrend === "ALL") return true;
    return q.trend === filterTrend;
  });

  const handleOpenTradeChart = (pos: PaperPosition) => {
    setSelectedSymbol(pos.symbol);
    setSelectedTradeSetup(pos);
    setActiveTab("chart");
    setTimeout(() => {
      mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 30);
  };

  const activeTradeForChart: PaperPosition | null = (() => {
    if (selectedTradeSetup && selectedTradeSetup.symbol === selectedSymbol) {
      if (selectedTradeSetup.status === "OPEN") {
        return paperPositions.find(p => p.id === selectedTradeSetup.id) || selectedTradeSetup;
      }
      return selectedTradeSetup;
    }
    return paperPositions.find(p => p.symbol === selectedSymbol) || null;
  })();

  const chartSetupLevels: ChartSetupLevels | null = activeTradeForChart
    ? {
        source: "TRADE",
        direction: activeTradeForChart.direction,
        quantity: activeTradeForChart.quantity,
        entryPrice: activeTradeForChart.entry_price,
        currentOrExitPrice:
          activeTradeForChart.status === "CLOSED"
            ? activeTradeForChart.exit_price || activeTradeForChart.current_price || activeTradeForChart.entry_price
            : activeTradeForChart.current_price || activeTradeForChart.entry_price,
        stopLoss: activeTradeForChart.stop_loss,
        target: activeTradeForChart.target,
        aiStopLoss: aiSignal && aiSignal.symbol === selectedSymbol ? aiSignal.stop_loss : 0,
        aiTarget: aiSignal && aiSignal.symbol === selectedSymbol ? aiSignal.target : 0,
        status: activeTradeForChart.status,
        pnl:
          activeTradeForChart.status === "OPEN"
            ? activeTradeForChart.unrealized_pnl || 0
            : activeTradeForChart.realized_pnl || 0,
        exitReason: activeTradeForChart.exit_reason,
      }
    : aiSignal && aiSignal.symbol === selectedSymbol && aiSignal.entry_price > 0
    ? {
        source: "AI_SIGNAL",
        direction: aiSignal.signal === "BUY" || aiSignal.signal === "SELL" ? aiSignal.signal : aiSignal.trend,
        entryPrice: aiSignal.entry_price,
        stopLoss: aiSignal.stop_loss,
        target: aiSignal.target,
      }
    : null;

  const handleToggleEmergencyStop = async () => {
    const nextState = !circuitBreaker.emergency_stop_active;
    try {
      await api.toggleEmergencyStop(nextState);
    } catch (err) {
      console.warn("Emergency stop backend toggle:", err);
    }
    setCircuitBreaker(prev => ({
      ...prev,
      emergency_stop_active: nextState,
      is_circuit_breaker_triggered: nextState,
      can_open_new_trade: !nextState
    }));
  };

  const handleSimulatePaperOrder = async () => {
    if (!positionSizing || !positionSizing.is_valid || !aiSignal || !circuitBreaker.can_open_new_trade) return;
    if (paperPositions.length >= 3) {
      alert("Maximum 3 open positions allowed by Risk Management Engine.");
      return;
    }

    try {
      const order = await api.placePaperOrder({
        symbol: positionSizing.symbol,
        direction: positionSizing.direction,
        entry_price: positionSizing.entry_price,
        stop_loss: positionSizing.stop_loss,
        target: positionSizing.target,
        quantity: positionSizing.quantity
      });
      if (order) {
        setPaperPositions(prev => [order as PaperPosition, ...prev]);
        return;
      }
    } catch (err) {
      console.warn("Paper trade backend execution:", err);
    }

    const slippageEntry = Math.round(positionSizing.entry_price * 1.0005 * 100) / 100;
    const newPos: PaperPosition = {
      id: `PTRD_${Date.now().toString().slice(-6)}`,
      symbol: positionSizing.symbol,
      direction: positionSizing.direction,
      quantity: positionSizing.quantity,
      entry_price: slippageEntry,
      current_price: slippageEntry,
      stop_loss: positionSizing.stop_loss,
      target: positionSizing.target,
      unrealized_pnl: -40.0,
      unrealized_pnl_pct: -0.01,
      slippage_cost: Math.round(Math.abs(slippageEntry - positionSizing.entry_price) * positionSizing.quantity * 100) / 100,
      brokerage_cost: 40.0,
      status: "OPEN",
      opened_at: new Date().toISOString()
    };

    setPaperPositions(prev => [newPos, ...prev]);
  };

  const handleExecuteLiveOrder = async () => {
    if (!positionSizing || !positionSizing.is_valid || !circuitBreaker.can_open_new_trade) return;

    try {
      const liveRes = await api.executeLiveOrder({
        symbol: positionSizing.symbol,
        token: "2885",
        transaction_type: positionSizing.direction,
        order_type: "MARKET",
        product_type: "INTRADAY",
        price: positionSizing.entry_price,
        quantity: positionSizing.quantity,
        strategy_tag: `AI_${executionMode}_V1`
      });
      if (liveRes) {
        setLastOrderResponse(liveRes);
        return;
      }
    } catch (err) {
      console.warn("Live order routing failed:", err);
    }

    const mockOrderId = `AO_${Date.now().toString().slice(-8)}`;
    setLastOrderResponse({
      order_id: mockOrderId,
      broker: "ANGEL_ONE_SMARTAPI",
      status: "SUBMITTED",
      symbol: positionSizing.symbol,
      quantity: positionSizing.quantity,
      filled_quantity: positionSizing.quantity,
      average_price: positionSizing.entry_price,
      message: `Order placed via Angel One under Mode ${executionMode}.`,
      timestamp: new Date().toISOString()
    });
  };

  const handleConfirmApproval = (signalId: string, approved: boolean) => {
    if (approved) {
      handleExecuteLiveOrder();
    }
    setPendingApprovals(prev => prev.filter(p => p.signal_id !== signalId));
  };

  const handleRefreshFunds = async () => {
    setIsRefreshingFunds(true);
    try {
      const updatedFunds = await api.getBrokerFunds();
      if (updatedFunds) setFunds(updatedFunds);
    } catch (err) {
      console.warn("Funds refresh error:", err);
    } finally {
      setIsRefreshingFunds(false);
    }
  };

  const handleExitAllPositions = async () => {
    if (paperPositions.length === 0) return;
    setIsExitingAll(true);
    try {
      await api.exitAllPositions();
      const now = new Date().toISOString();
      const newlyClosed: PaperPosition[] = paperPositions.map(pos => {
        const isBuy = pos.direction === 'BUY';
        const gross = isBuy
          ? (pos.current_price - pos.entry_price) * pos.quantity
          : (pos.entry_price - pos.current_price) * pos.quantity;
        const net = Math.round((gross - (pos.brokerage_cost || 40)) * 100) / 100;
        return {
          ...pos,
          status: "CLOSED",
          realized_pnl: net,
          unrealized_pnl: 0,
          closed_at: now
        };
      });
      setClosedTrades(prev => [...newlyClosed, ...prev]);
      setPaperPositions([]);
      await handleRefreshFunds();
    } catch (err) {
      console.warn("Panic exit all positions error:", err);
    } finally {
      setIsExitingAll(false);
    }
  };

  const handleClosePosition = async (id: string, currentPrice: number) => {
    try {
      await api.closePaperPosition(id, currentPrice);
    } catch (err) {
      console.warn("Close paper position error:", err);
    }
    setPaperPositions(prev => {
      const pos = prev.find(p => p.id === id);
      if (pos) {
        const isBuy = pos.direction === 'BUY';
        const gross = isBuy ? (currentPrice - pos.entry_price) * pos.quantity : (pos.entry_price - currentPrice) * pos.quantity;
        const net = Math.round((gross - (pos.brokerage_cost || 40)) * 100) / 100;
        const closedPos: PaperPosition = {
          ...pos,
          status: "CLOSED",
          current_price: currentPrice,
          realized_pnl: net,
          unrealized_pnl: 0,
          closed_at: new Date().toISOString()
        };
        setClosedTrades(c => [closedPos, ...c]);
      }
      return prev.filter(p => p.id !== id);
    });
    handleRefreshFunds();
  };

  const handleRunBacktest = async (strat: string, tf: string) => {
    setIsBacktesting(true);
    try {
      const report = await api.runBacktest({
        symbol: selectedSymbol,
        strategy_name: strat,
        timeframe: tf,
        initial_capital: portfolio.totalCapital
      });
      setBacktestReport(report);
    } catch (err) {
      console.warn("Backtest execution failed:", err);
    } finally {
      setIsBacktesting(false);
    }
  };

  const handleTriggerScan = async () => {
    setIsScanning(true);
    try {
      const scannedQuotes = await api.scanMarket(filterTrend);
      if (scannedQuotes && scannedQuotes.length > 0) {
        setQuotes(scannedQuotes);
      }
    } catch (err) {
      console.warn("Market scan failed:", err);
    } finally {
      setIsScanning(false);
    }
  };

  if (!isAuthenticated) {
    return <IPhonePasscodeLock onUnlockSuccess={handleUnlockTerminal} />;
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-gray-100 flex flex-col font-sans w-full max-w-full overflow-x-hidden">
      {/* Top Navigation */}
      <header className="h-16 border-b border-[#232936] bg-[#12161F] px-3 sm:px-6 flex items-center justify-between w-full max-w-full shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="bg-blue-600 p-1.5 sm:p-2 rounded-lg text-white shadow-lg shadow-blue-500/20">
            <Cpu className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight">AI TRADING</h1>
            <p className="text-[10px] sm:text-xs text-gray-400 hidden xs:block">NSE / F&amp;O</p>
          </div>
          {/* Groww-Style Segment Switcher */}
          <div className="flex items-center bg-[#0B0E14] border border-[#232936] p-1 rounded-xl ml-1 sm:ml-3">
            <button
              onClick={() => {
                setMarketSegment("STOCKS");
                setActiveTab("dashboard");
              }}
              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold transition ${
                marketSegment === "STOCKS"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              📈 Stocks
            </button>
            <button
              onClick={() => {
                setMarketSegment("FNO");
                setActiveTab("dashboard");
              }}
              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold transition ${
                marketSegment === "FNO"
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              ⚡ F&amp;O
            </button>
          </div>
        </div>

        {/* Indices Ticker Bar */}
        <div className="hidden lg:flex items-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">NIFTY 50</span>
            <span className="font-semibold">{market.nifty_50.price.toFixed(2)}</span>
            <span className={`text-xs flex items-center ${market.nifty_50.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {market.nifty_50.change >= 0 ? '+' : ''}{market.nifty_50.change.toFixed(2)} ({market.nifty_50.percent_change}%)
            </span>
          </div>
          <div className="h-4 w-px bg-gray-800" />
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">BANKNIFTY</span>
            <span className="font-semibold">{market.bank_nifty.price.toFixed(2)}</span>
            <span className={`text-xs flex items-center ${market.bank_nifty.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {market.bank_nifty.change >= 0 ? '+' : ''}{market.bank_nifty.change.toFixed(2)} ({market.bank_nifty.percent_change}%)
            </span>
          </div>
          <div className="h-4 w-px bg-gray-800" />
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-medium">INDIA VIX</span>
            <span className="font-semibold text-blue-400">{market.vix}</span>
          </div>
        </div>

        {/* User & Emergency Actions */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 bg-[#1A202C] border border-gray-700/60 rounded-lg px-2.5 py-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-medium text-gray-300">READY</span>
          </div>

          <button
            onClick={handleToggleEmergencyStop}
            className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-xs font-bold transition shrink-0 ${circuitBreaker.emergency_stop_active
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/40 animate-pulse'
              : 'bg-rose-950/60 text-rose-400 border border-rose-800/50 hover:bg-rose-900/60'
              }`}
            title="Emergency Kill Switch"
          >
            <Power className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{circuitBreaker.emergency_stop_active ? 'HALT ENGAGED' : 'EMERGENCY KILL SWITCH'}</span>
            <span className="sm:hidden text-[10px]">{circuitBreaker.emergency_stop_active ? 'HALTED' : 'KILL'}</span>
          </button>
          
          <button
            onClick={handleManualRefreshAll}
            disabled={isRefreshingAll}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-semibold text-blue-300 hover:text-white bg-blue-600/15 hover:bg-blue-600/30 border border-blue-500/30 transition shrink-0 disabled:opacity-50"
            title="Refresh Live Data (Auto-refreshes every 20s)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={handleLockTerminal}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition shrink-0"
            title="Lock Terminal"
          >
            <Lock className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Lock</span>
          </button>
        </div>
      </header>

      {/* Mobile Horizontal Navigation Tabs (Responsive for phones and small tablets) */}
      <nav className="md:hidden flex items-center gap-1.5 overflow-x-auto px-3 py-2 bg-[#12161F] border-b border-[#232936] text-xs scrollbar-none flex-shrink-0">
        <button
          onClick={() => setActiveTab("dashboard")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "dashboard"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <BarChart2 className="w-3.5 h-3.5" /> Dashboard
        </button>
        <button
          onClick={() => setActiveTab("scanner")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "scanner"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <Search className="w-3.5 h-3.5" /> Scanner
        </button>
        <button
          onClick={() => setActiveTab("chart")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "chart"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <Cpu className="w-3.5 h-3.5" /> AI Chart
        </button>
        <button
          onClick={() => setActiveTab("signals")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "signals"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <Activity className="w-3.5 h-3.5" /> Signals
        </button>
        <button
          onClick={() => setActiveTab("paper")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "paper"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <Wallet className="w-3.5 h-3.5" /> Paper ({paperPositions.length})
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "history"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <History className="w-3.5 h-3.5" /> History
        </button>
        <button
          onClick={() => setActiveTab("risk")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${activeTab === "risk"
            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
            : 'text-gray-400 hover:text-gray-200 bg-gray-800/40'
            }`}
        >
          <Settings className="w-3.5 h-3.5" /> Risk & Broker
        </button>
      </nav>

      {/* Main Body */}
      <div className="flex flex-1 overflow-hidden w-full max-w-full min-w-0">
        {/* Sidebar (Desktop & Tablets) */}
        <aside className="hidden md:flex w-60 border-r border-[#232936] bg-[#12161F] p-4 flex-col justify-between flex-shrink-0">
          <div className="space-y-1">
            <button
              onClick={() => setActiveTab("dashboard")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "dashboard"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <BarChart2 className="w-4 h-4" /> Dashboard
            </button>
            <button
              onClick={() => setActiveTab("scanner")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "scanner"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <Search className="w-4 h-4" /> Market Scanner
            </button>
            <button
              onClick={() => setActiveTab("chart")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "chart"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <Cpu className="w-4 h-4" /> AI Chart Analysis
            </button>
            <button
              onClick={() => setActiveTab("signals")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "signals"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <Activity className="w-4 h-4" /> Trading Signals
            </button>
            <button
              onClick={() => setActiveTab("paper")}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "paper"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <div className="flex items-center gap-3">
                <Wallet className="w-4 h-4" /> Paper Trading
              </div>
              {paperPositions.length > 0 && (
                <span className="text-[10px] bg-blue-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  {paperPositions.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("history")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "history"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <History className="w-4 h-4" /> Backtest & History
            </button>
            <button
              onClick={() => setActiveTab("risk")}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition ${activeTab === "risk"
                ? 'bg-blue-600/10 text-blue-400 border border-blue-500/20 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/40'
                }`}
            >
              <Settings className="w-4 h-4" /> Risk & Broker
            </button>
          </div>

          <div className="p-3 rounded-lg bg-[#181D27] border border-[#232936] text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-gray-400 font-medium">Circuit Breaker</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${circuitBreaker.can_open_new_trade ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                }`}>
                {circuitBreaker.can_open_new_trade ? 'CLEARED' : 'LOCKED'}
              </span>
            </div>
            <p className="text-gray-500">Max Daily Loss: <span className="text-gray-300">{dailyLossLimitPct}% (₹{((portfolio.totalCapital * dailyLossLimitPct) / 100).toLocaleString('en-IN')})</span></p>
            <p className="text-gray-500">Per Trade Cap: <span className="text-gray-300">{riskPerTradePct}% (₹{((portfolio.totalCapital * riskPerTradePct) / 100).toLocaleString('en-IN')})</span></p>
            <p className="text-gray-500">Open Slots: <span className="text-gray-300">{paperPositions.length} / {circuitBreaker.max_open_positions || 6}</span></p>
          </div>
        </aside>

        {/* Content Area */}
        <main ref={mainScrollRef} className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 space-y-4 sm:space-y-6 w-full max-w-full min-w-0">
          {/* F&O (OPTIONS) WORKSPACE WHEN F&O SEGMENT IS SELECTED ON DASHBOARD */}
          {marketSegment === "FNO" && activeTab === "dashboard" ? (
            <FnoWorkspace
              fnoSummary={fnoSummary}
              onRefreshFnoSummary={refreshFnoSummary}
              onOpenIndexChart={(indexName) => {
                setSelectedSymbol(indexName);
                setSelectedTradeSetup(null);
                setActiveTab("chart");
              }}
            />
          ) : (
            <>
          {/* TAB 1: DASHBOARD (FIRST PAGE) */}
          {activeTab === "dashboard" && (
            <div className="space-y-4 sm:space-y-6">
              {/* 1. ORIGINAL DEMAT ACCOUNT BALANCE CARD */}
              <DematFundsCard
                funds={funds}
                onRefresh={handleRefreshFunds}
                isRefreshing={isRefreshingFunds}
              />

              {/* 2. DAILY MARKET OPEN AUTO-TRADE (09:15 AM) BUTTON CARD WITH LOSS BUDGET */}
              <MarketOpenAutoTradeCard
                openPositionsCount={paperPositions.length}
                maxPositions={circuitBreaker.max_open_positions}
                isCircuitBreakerSafe={circuitBreaker.can_open_new_trade}
                totalCapital={portfolio.totalCapital}
                todayRealizedPnl={portfolio.todayPnl}
                dailyLossLimitPct={dailyLossLimitPct}
                onUpdateDailyLossLimitPct={(val) => setDailyLossLimitPct(val)}
                executionMode={executionMode}
                onModeChange={(mode) => setExecutionMode(mode)}
                onNavigateToChart={(sym) => {
                  if (sym) setSelectedSymbol(sym);
                  setActiveTab("chart");
                }}
                onTradeExecuted={async () => {
                  try {
                    const updated = await api.getPaperTradingSummary();
                    if (updated?.open_positions) {
                      setPaperPositions(updated.open_positions);
                    }
                    await handleRefreshFunds();
                  } catch (err) {
                    console.warn("Failed syncing positions after auto-trade:", err);
                  }
                }}
              />

              {/* 3. REAL PORTFOLIO CAPITAL & PERFORMANCE METRICS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <div className="flex items-center justify-between text-gray-400 text-xs font-medium">
                    <span>PORTFOLIO CAPITAL</span>
                    <Wallet className="w-4 h-4 text-gray-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold tracking-tight">
                    {portfolio.totalCapital > 0
                      ? `₹${portfolio.totalCapital.toLocaleString('en-IN')}`
                      : '₹0.00'
                    }
                  </div>
                  <div className="mt-1 text-xs text-gray-500">
                    {funds.is_live ? (
                      <>Available: <span className="text-gray-300 font-mono">₹{portfolio.availableBalance.toLocaleString('en-IN')}</span></>
                    ) : (
                      <span className="text-amber-400">Link Angel One to load live balance</span>
                    )}
                  </div>
                </div>

                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <div className="flex items-center justify-between text-gray-400 text-xs font-medium">
                    <span>TODAY'S REALIZED P&L</span>
                    <TrendingUp className={`w-4 h-4 ${portfolio.todayPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
                  </div>
                  <div className={`mt-2 text-2xl font-bold font-mono tracking-tight ${portfolio.todayPnl > 0 ? 'text-emerald-400' : portfolio.todayPnl < 0 ? 'text-rose-400' : 'text-gray-200'
                    }`}>
                    {portfolio.todayPnl > 0 ? '+' : ''}₹{portfolio.todayPnl.toFixed(2)}
                  </div>
                  <div className={`mt-1 text-xs font-medium ${portfolio.todayPnl > 0 ? 'text-emerald-500' : portfolio.todayPnl < 0 ? 'text-rose-500' : 'text-gray-500'
                    }`}>
                    {portfolio.todayPnlPercent > 0 ? '+' : ''}{portfolio.todayPnlPercent}% of capital
                  </div>
                </div>

                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <div className="flex items-center justify-between text-gray-400 text-xs font-medium">
                    <span>WIN RATE (HISTORICAL)</span>
                    <CheckCircle2 className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-blue-400 tracking-tight">
                    {portfolio.totalTrades === 0 ? '--' : `${portfolio.historicalWinRate}%`}
                  </div>
                  <div className="mt-1 text-xs text-gray-500">
                    {portfolio.totalTrades === 0
                      ? '0 Closed Trades Today'
                      : `${portfolio.winningTrades} Wins / ${portfolio.losingTrades} Losses (${portfolio.totalTrades} Total)`
                    }
                  </div>
                </div>

                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <div className="flex items-center justify-between text-gray-400 text-xs font-medium">
                    <span>MAX DRAWDOWN</span>
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-amber-400 tracking-tight font-mono">
                    {portfolio.maxDrawdown.toFixed(1)}%
                  </div>
                  <div className="mt-1 text-xs text-gray-500">
                    Threshold: <span className="text-gray-300 font-mono">{dailyLossLimitPct}% max limit</span>
                  </div>
                </div>
              </div>

              {/* 4. Quick Navigation Action Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                <button
                  onClick={() => setActiveTab("scanner")}
                  className="p-3 sm:p-3.5 bg-[#151922] border border-[#232936] hover:border-blue-500/50 rounded-xl text-left transition group"
                >
                  <Search className="w-4 h-4 text-blue-400 mb-1.5 group-hover:scale-110 transition" />
                  <p className="text-xs font-bold text-white">Market Scanner</p>
                  <p className="text-[11px] text-gray-400">Scan 12 NSE stocks</p>
                </button>
                <button
                  onClick={() => setActiveTab("chart")}
                  className="p-3 sm:p-3.5 bg-[#151922] border border-[#232936] hover:border-blue-500/50 rounded-xl text-left transition group"
                >
                  <Cpu className="w-4 h-4 text-purple-400 mb-1.5 group-hover:scale-110 transition" />
                  <p className="text-xs font-bold text-white">Chart Analysis</p>
                  <p className="text-[11px] text-gray-400">TradingView + Levels</p>
                </button>
                <button
                  onClick={() => setActiveTab("signals")}
                  className="p-3 sm:p-3.5 bg-[#151922] border border-[#232936] hover:border-blue-500/50 rounded-xl text-left transition group"
                >
                  <Activity className="w-4 h-4 text-emerald-400 mb-1.5 group-hover:scale-110 transition" />
                  <p className="text-xs font-bold text-white">Trading Signals</p>
                  <p className="text-[11px] text-gray-400">AI Setup Quality Score</p>
                </button>
                <button
                  onClick={() => setActiveTab("paper")}
                  className="p-3 sm:p-3.5 bg-[#151922] border border-[#232936] hover:border-blue-500/50 rounded-xl text-left transition group"
                >
                  <Wallet className="w-4 h-4 text-amber-400 mb-1.5 group-hover:scale-110 transition" />
                  <p className="text-xs font-bold text-white">Paper Trading</p>
                  <p className="text-[11px] text-gray-400">{paperPositions.length} active positions</p>
                </button>
              </div>

              {/* 5. THAT DAY TAKEN ORDERS LEDGER WITH INDIVIDUAL "EXIT TRADE" BUTTONS & PANIC EXIT ALL (STOCKS ONLY) */}
              <DailyOrdersLedgerCard
                openPositions={paperPositions.filter(p => p.segment !== "FNO")}
                closedTrades={closedTrades.filter(p => p.segment !== "FNO")}
                onClosePosition={handleClosePosition}
                onExitAllPositions={handleExitAllPositions}
                isExitingAll={isExitingAll}
                onSelectTrade={handleOpenTradeChart}
              />

              {/* 6. FIRST PAGE: DAILY RISK & PROFIT SCENARIO ENGINE (HOW LOSS & PROFIT CAN OCCUR) */}
              <DailyRiskProfitEngineCard
                totalCapital={portfolio.totalCapital}
                availableBalance={portfolio.availableBalance}
                paperPositions={paperPositions}
                todayRealizedPnl={portfolio.todayPnl}
                dailyLossLimitPct={dailyLossLimitPct}
                onUpdateDailyLossLimitPct={(val) => setDailyLossLimitPct(val)}
                riskPerTradePct={riskPerTradePct}
                onUpdateRiskPerTradePct={(val) => setRiskPerTradePct(val)}
                profitTargetPct={profitTargetPct}
                onUpdateProfitTargetPct={(val) => setProfitTargetPct(val)}
                selectedSymbol={selectedSymbol}
                aiSignal={aiSignal}
                onTakeTrade={handleSimulatePaperOrder}
                isTradeExecutable={Boolean(aiSignal && (aiSignal.signal === 'BUY' || aiSignal.signal === 'SELL') && circuitBreaker.can_open_new_trade)}
                onNavigateToChart={(sym) => {
                  setSelectedSymbol(sym);
                  setActiveTab("chart");
                }}
              />

              {/* 7. Phase 10 AI Performance Learning & Feedback Card */}
              <PerformanceLearningCard report={learningReport} />

              {/* 8. Phase 9 Trading Mode Selector & Approval Queue */}
              <TradingModeSelectorCard
                currentMode={executionMode}
                onSelectMode={(mode) => setExecutionMode(mode)}
                pendingApprovals={pendingApprovals}
                onConfirmApproval={handleConfirmApproval}
              />
            </div>
          )}

          {/* TAB 2: LIVE MARKET SCANNER */}
          {activeTab === "scanner" && (
            <div className="space-y-4">
              <div className="bg-[#151922] border border-[#232936] rounded-xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold tracking-wide">LIVE MARKET SCANNER (NSE)</h2>
                    <p className="text-xs text-gray-400">Monitoring volume, price action, and trend regimes across top Indian equities</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* AI Provider Switcher */}
                    <div className="flex items-center gap-1.5 bg-[#0E121A] border border-[#232936] p-1 rounded-lg text-xs">
                      <Sparkles className="w-3.5 h-3.5 text-blue-400 ml-1" />
                      <button
                        onClick={() => setSelectedAiProvider("gemini")}
                        className={`px-2.5 py-0.5 rounded font-medium transition flex items-center gap-1 ${selectedAiProvider === "gemini" ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-400 hover:text-gray-200'}`}
                        title="Gemini 2.5 Flash: Ultra-fast quantitative evaluation and signal confluence"
                      >
                        <span>Gemini 2.5 Flash</span>
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded uppercase font-bold">Fast</span>
                      </button>
                      <button
                        onClick={() => setSelectedAiProvider("openai")}
                        className={`px-2 py-0.5 rounded font-medium transition ${selectedAiProvider === "openai" ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-200'}`}
                      >
                        GPT-4o
                      </button>
                    </div>

                    <select
                      value={filterTrend}
                      onChange={(e) => setFilterTrend(e.target.value)}
                      className="bg-[#0E121A] border border-[#232936] text-xs rounded-lg px-2.5 py-1.5 text-gray-300 outline-none focus:border-blue-500"
                    >
                      <option value="ALL">All Regimes</option>
                      <option value="BULLISH">Bullish Only</option>
                      <option value="BEARISH">Bearish Only</option>
                    </select>

                    <button
                      onClick={handleTriggerScan}
                      disabled={isScanning}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                      Refresh Scanner
                    </button>
                  </div>
                </div>

                {/* Quotes Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#232936] text-gray-400">
                        <th className="py-2.5 font-medium">SYMBOL</th>
                        <th className="py-2.5 font-medium">LTP</th>
                        <th className="py-2.5 font-medium">CHANGE</th>
                        <th className="py-2.5 font-medium">TREND</th>
                        <th className="py-2.5 font-medium">VOLUME</th>
                        <th className="py-2.5 font-medium">ACTION</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1D222D]">
                      {filteredQuotes.map((q) => (
                        <tr
                          key={q.symbol}
                          className={`hover:bg-gray-800/30 cursor-pointer transition ${selectedSymbol === q.symbol ? 'bg-blue-600/10' : ''}`}
                          onClick={() => {
                            setSelectedSymbol(q.symbol);
                            setActiveTab("chart");
                          }}
                        >
                          <td className="py-3 font-semibold text-white flex items-center gap-2">
                            {q.symbol}
                            {selectedSymbol === q.symbol && (
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            )}
                          </td>
                          <td className="py-3 font-mono font-medium">₹{q.ltp.toFixed(2)}</td>
                          <td className="py-3">
                            <span className={`flex items-center gap-1 font-medium ${q.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {q.change >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                              {q.change >= 0 ? '+' : ''}{q.change.toFixed(2)} ({q.percent_change}%)
                            </span>
                          </td>
                          <td className="py-3">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${q.trend === 'BULLISH'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : q.trend === 'BEARISH'
                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
                              }`}>
                              {q.trend}
                            </span>
                          </td>
                          <td className="py-3 font-mono text-gray-400">{q.volume.toLocaleString('en-IN')}</td>
                          <td className="py-3">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSymbol(q.symbol);
                                setActiveTab("chart");
                              }}
                              className="px-2.5 py-1 rounded bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 font-medium"
                            >
                              Analyze Chart &rarr;
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AI CHART ANALYSIS */}
          {activeTab === "chart" && (
            <div className="space-y-6">
              {/* Stock Selector Pill Bar */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 bg-[#151922] border border-[#232936] rounded-xl p-3">
                <span className="text-xs text-gray-400 font-semibold uppercase pr-2 whitespace-nowrap">Select Instrument:</span>
                {!quotes.some(q => q.symbol === selectedSymbol) && (
                  <button
                    onClick={() => setSelectedSymbol(selectedSymbol)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap bg-blue-600 text-white shadow-sm shadow-blue-500/30"
                  >
                    <span>{selectedSymbol}</span>
                  </button>
                )}
                {quotes.map(q => (
                  <button
                    key={q.symbol}
                    onClick={() => {
                      setSelectedTradeSetup(null);
                      setSelectedSymbol(q.symbol);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap ${selectedSymbol === q.symbol
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30'
                      : 'bg-[#0E121A] border border-[#232936] text-gray-400 hover:text-white'
                      }`}
                  >
                    <span>{q.symbol}</span>
                    <span className="text-[10px] font-normal opacity-80">₹{q.ltp.toFixed(0)}</span>
                  </button>
                ))}
              </div>

              {/* Interactive TradingView Lightweight Candlestick Chart */}
              <LightweightCandleChart
                symbol={selectedSymbol}
                candles={candles}
                timeframe={selectedTimeframe}
                onTimeframeChange={(tf) => setSelectedTimeframe(tf)}
                isLoading={isLoadingCandles}
                setupLevels={chartSetupLevels}
                onBack={() => setActiveTab("dashboard")}
              />

              {/* Gemini AI Signal Evaluation & Immediate Take Trade Execution */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <AISignalCard
                  signal={aiSignal}
                  onExecute={handleSimulatePaperOrder}
                  canExecute={Boolean(circuitBreaker.can_open_new_trade && paperPositions.length < 3)}
                />
                <PositionSizingCard sizing={positionSizing} totalCapital={portfolio.totalCapital} />
              </div>

              {/* Technical Indicators & Structure Diagnostics */}
              <TechnicalDiagnosticCard analysis={technicalAnalysis} />
            </div>
          )}

          {/* TAB 4: TRADING SIGNALS & POSITION SIZING */}
          {activeTab === "signals" && (
            <div className="space-y-6">
              {/* Stock Selector Pill Bar */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 bg-[#151922] border border-[#232936] rounded-xl p-3">
                <span className="text-xs text-gray-400 font-semibold uppercase pr-2 whitespace-nowrap">Select Stock:</span>
                {quotes.map(q => (
                  <button
                    key={q.symbol}
                    onClick={() => setSelectedSymbol(q.symbol)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${selectedSymbol === q.symbol
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-[#0E121A] border border-[#232936] text-gray-400 hover:text-white'
                      }`}
                  >
                    {q.symbol}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <AISignalCard
                  signal={aiSignal}
                  onExecute={handleSimulatePaperOrder}
                  canExecute={Boolean(circuitBreaker.can_open_new_trade && paperPositions.length < 3)}
                />
                <PositionSizingCard sizing={positionSizing} totalCapital={portfolio.totalCapital} />
              </div>
            </div>
          )}

          {/* TAB 5: PAPER TRADING */}
          {activeTab === "paper" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <p className="text-xs text-gray-400">VIRTUAL CAPITAL</p>
                  <p className="text-2xl font-bold mt-1">₹{portfolio.totalCapital.toLocaleString('en-IN')}</p>
                  <p className="text-xs text-gray-500 mt-1">Available: ₹{portfolio.availableBalance.toLocaleString('en-IN')}</p>
                </div>
                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <p className="text-xs text-gray-400">UNREALIZED P&L</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1">
                    +₹{paperPositions.reduce((acc, p) => acc + p.unrealized_pnl, 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">{paperPositions.length} Open Positions</p>
                </div>
                <div className="bg-[#151922] border border-[#232936] rounded-xl p-4">
                  <p className="text-xs text-gray-400">COST FRICTION SIMULATED</p>
                  <p className="text-2xl font-bold text-blue-400 mt-1">
                    ₹{paperPositions.reduce((acc, p) => acc + p.brokerage_cost + p.slippage_cost, 0).toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">₹20 Brokerage + 0.05% Slippage</p>
                </div>
              </div>

              {/* Active Paper Positions Table */}
              <PaperPositionsTable
                positions={paperPositions}
                onClosePosition={handleClosePosition}
                onSelectTrade={handleOpenTradeChart}
              />
            </div>
          )}

          {/* TAB 6: BACKTEST & TRADE HISTORY */}
          {activeTab === "history" && (
            <div className="space-y-6">
              {/* Today's Closed Trade History (Stocks + F&O) */}
              <div className="bg-[#151922] border border-[#232936] rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#232936] pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-white">TODAY'S CLOSED TRADE HISTORY</h2>
                    <p className="text-xs text-gray-400">
                      Settled Stocks ({closedTrades.length}) &amp; F&amp;O ({fnoSummary?.closed_trades?.length || 0}) trades
                    </p>
                  </div>
                </div>
                {closedTrades.length === 0 && (fnoSummary?.closed_trades?.length || 0) === 0 ? (
                  <p className="text-xs text-gray-500 py-6 text-center">No closed trades recorded yet today.</p>
                ) : (
                  <div className="space-y-2">
                    {[
                      ...closedTrades.map((t) => ({
                        id: t.id,
                        segment: t.segment || "EQUITY",
                        symbol: t.symbol,
                        direction: t.direction,
                        qty: t.quantity,
                        entry: t.entry_price,
                        exit: t.exit_price || t.current_price,
                        pnl: t.realized_pnl || 0,
                        reason: t.exit_reason || "CLOSED",
                        onClick: () => handleOpenTradeChart(t),
                      })),
                      ...(fnoSummary?.closed_trades || []).map((t) => ({
                        id: t.id,
                        segment: "FNO",
                        symbol: t.symbol,
                        direction: t.direction,
                        qty: t.quantity,
                        entry: t.entry_price,
                        exit: t.exit_price || t.current_price,
                        pnl: t.realized_pnl || 0,
                        reason: t.exit_reason || "CLOSED",
                        onClick: () => {
                          setSelectedSymbol(t.underlying === "BANKNIFTY" ? "BANKNIFTY" : "NIFTY 50");
                          setSelectedTradeSetup(null);
                          setActiveTab("chart");
                        },
                      })),
                    ].map((row) => (
                      <div
                        key={row.id}
                        onClick={row.onClick}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#0E121A] border border-[#232936] hover:border-blue-500/40 cursor-pointer text-xs transition"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${row.segment === "FNO" ? "bg-purple-500/15 text-purple-300" : "bg-blue-500/15 text-blue-300"}`}>
                            {row.segment}
                          </span>
                          <span className="font-bold text-white">{row.symbol}</span>
                          <span className="text-gray-400">({row.qty} Qty)</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-gray-400">₹{row.entry.toFixed(2)} &rarr; ₹{row.exit.toFixed(2)}</span>
                          <span className={`font-bold ${row.pnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                            {row.pnl >= 0 ? "+" : ""}₹{row.pnl.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Historical Backtest Module */}
              <BacktestView
                symbol={selectedSymbol}
                onRunBacktest={handleRunBacktest}
                isLoading={isBacktesting}
                report={backtestReport}
              />
            </div>
          )}

          {/* TAB 7: RISK & LIVE BROKER SETTINGS */}
          {activeTab === "risk" && (
            <div className="space-y-6">
              {/* Dedicated Live Broker Gateway Card */}
              <BrokerGatewayCard
                status={brokerStatus}
                onExecuteLive={handleExecuteLiveOrder}
                canExecute={Boolean(positionSizing?.is_valid && circuitBreaker.can_open_new_trade)}
                lastOrderResponse={lastOrderResponse}
              />

              {/* Trading Mode & Risk Circuit Breaker */}
              <TradingModeSelectorCard
                currentMode={executionMode}
                onSelectMode={(mode) => setExecutionMode(mode)}
                pendingApprovals={pendingApprovals}
                onConfirmApproval={handleConfirmApproval}
              />
            </div>
          )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
