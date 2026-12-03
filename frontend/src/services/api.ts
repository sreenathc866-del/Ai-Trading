import type {
  MarketOverviewData,
  StockQuote,
  Candle,
  TechnicalAnalysisResponse,
  AISignalEvaluation,
  PositionSizingResult,
  CircuitBreakerStatus,
  PaperTradingSummary,
  PaperPosition,
  BacktestPerformanceReport,
  BrokerConnectionStatus,
  TradingModeStatus,
  LiveOrderResponse,
  AIHistoricalLearningReport,
  OptionChainResponse,
  AISpreadSignal,
  FnoSummary,
  FnoPosition
} from '../types';

// In production (e.g. Render where frontend and backend are served together),
// fallback to relative '/api/v1' instead of localhost:8000
const BASE_URL = import.meta.env.VITE_BACKEND_API_URL || (typeof window !== 'undefined' && window.location.origin ? `${window.location.origin}/api/v1` : 'http://localhost:8000/api/v1');

async function fetchJson<T>(url: string, options?: RequestInit, fallback?: T | null, timeoutMs: number = 25000): Promise<T> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {})
      }
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      throw new Error(errBody?.detail || `API ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  } catch (error: any) {
    console.warn(`Fetch error for ${url}:`, error);
    if (fallback !== undefined && fallback !== null) {
      return fallback;
    }
    if (error?.name === 'AbortError' || error?.message?.includes('aborted')) {
      throw new Error('Connection timed out while contacting Angel One servers. Please try again.');
    }
    throw error;
  }
}

export const api = {
  async getMarketOverview(): Promise<MarketOverviewData> {
    return fetchJson<MarketOverviewData>(`${BASE_URL}/market/overview`, undefined, {
      market_status: "OPEN",
      market_trend: "BULLISH_CONSOLIDATION",
      volatility: "NORMAL",
      vix: 13.45,
      nifty_50: {
        symbol: "NIFTY 50",
        price: 24350.25,
        change: 142.15,
        percent_change: 0.59,
        trend: "BULLISH"
      },
      bank_nifty: {
        symbol: "BANKNIFTY",
        price: 52180.60,
        change: -85.30,
        percent_change: -0.16,
        trend: "NEUTRAL"
      },
      timestamp: new Date().toISOString()
    });
  },

  async scanMarket(trendFilter = "ALL"): Promise<StockQuote[]> {
    return fetchJson<StockQuote[]>(`${BASE_URL}/market/scan?trend_filter=${trendFilter}`, undefined, [
      {
        symbol: "RELIANCE",
        token: "2885",
        exchange: "NSE",
        ltp: 2985.40,
        open: 2970.00,
        high: 3012.00,
        low: 2965.00,
        close: 2970.50,
        change: 14.90,
        percent_change: 0.50,
        volume: 2450000,
        trend: "BULLISH",
        updated_at: new Date().toISOString()
      },
      {
        symbol: "TCS",
        token: "11536",
        exchange: "NSE",
        ltp: 4125.10,
        open: 4105.00,
        high: 4140.00,
        low: 4095.00,
        close: 4104.50,
        change: 20.60,
        percent_change: 0.50,
        volume: 1240000,
        trend: "BULLISH",
        updated_at: new Date().toISOString()
      },
      {
        symbol: "HDFCBANK",
        token: "1333",
        exchange: "NSE",
        ltp: 1675.80,
        open: 1685.00,
        high: 1690.00,
        low: 1668.00,
        close: 1684.20,
        change: -8.40,
        percent_change: -0.50,
        volume: 3890000,
        trend: "BEARISH",
        updated_at: new Date().toISOString()
      },
      {
        symbol: "INFY",
        token: "1594",
        exchange: "NSE",
        ltp: 1820.20,
        open: 1810.00,
        high: 1835.00,
        low: 1805.00,
        close: 1811.10,
        change: 9.10,
        percent_change: 0.50,
        volume: 1870000,
        trend: "BULLISH",
        updated_at: new Date().toISOString()
      },
      {
        symbol: "ICICIBANK",
        token: "4963",
        exchange: "NSE",
        ltp: 1260.50,
        open: 1255.00,
        high: 1268.00,
        low: 1250.00,
        close: 1254.20,
        change: 6.30,
        percent_change: 0.50,
        volume: 2100000,
        trend: "NEUTRAL",
        updated_at: new Date().toISOString()
      }
    ]);
  },

  async getCandles(symbol: string, interval = "FIFTEEN_MINUTE"): Promise<Candle[]> {
    return fetchJson<Candle[]>(`${BASE_URL}/market/candles/${symbol}?interval=${interval}`);
  },

  async getTechnicalAnalysis(symbol: string): Promise<TechnicalAnalysisResponse> {
    return fetchJson<TechnicalAnalysisResponse>(`${BASE_URL}/technical/analyze/${symbol}`);
  },

  async getAISignal(symbol: string, provider = "gemini"): Promise<AISignalEvaluation> {
    return fetchJson<AISignalEvaluation>(`${BASE_URL}/signals/evaluate/${symbol}?provider=${provider}`);
  },

  async calculatePositionSize(params: {
    symbol: string;
    direction: "BUY" | "SELL";
    entry_price: number;
    stop_loss: number;
    target: number;
    account_capital: number;
  }): Promise<PositionSizingResult> {
    return fetchJson<PositionSizingResult>(`${BASE_URL}/risk/calculate-size`, {
      method: "POST",
      body: JSON.stringify(params)
    });
  },

  async getCircuitBreakerStatus(capital = 500000.0): Promise<CircuitBreakerStatus> {
    return fetchJson<CircuitBreakerStatus>(`${BASE_URL}/risk/circuit-breaker?capital=${capital}`);
  },

  async getPaperTradingSummary(): Promise<PaperTradingSummary> {
    return fetchJson<PaperTradingSummary>(`${BASE_URL}/trades/summary`);
  },

  async runBacktest(params: {
    symbol: string;
    strategy_name: string;
    timeframe?: string;
    initial_capital?: number;
  }): Promise<BacktestPerformanceReport> {
    return fetchJson<BacktestPerformanceReport>(`${BASE_URL}/backtest/run`, {
      method: "POST",
      body: JSON.stringify({
        symbol: params.symbol,
        strategy_name: params.strategy_name,
        timeframe: params.timeframe || "FIFTEEN_MINUTE",
        initial_capital: params.initial_capital || 500000.0
      })
    });
  },

  async getBrokerStatus(): Promise<BrokerConnectionStatus> {
    return fetchJson<BrokerConnectionStatus>(`${BASE_URL}/broker/status`);
  },

  async connectBroker(): Promise<{ status: string; client_code?: string; message: string }> {
    return fetchJson(`${BASE_URL}/broker/connect`, { method: "POST" });
  },

  async configureBroker(creds: {
    api_key: string;
    client_code: string;
    password: string;
    totp_secret: string;
  }): Promise<{ status: string; client_code: string; is_authenticated: boolean; message: string }> {
    return fetchJson(`${BASE_URL}/broker/configure`, {
      method: "POST",
      body: JSON.stringify(creds)
    });
  },

  async getTradingModeStatus(): Promise<TradingModeStatus> {
    return fetchJson<TradingModeStatus>(`${BASE_URL}/modes/status`);
  },

  async getLearningInsights(): Promise<AIHistoricalLearningReport> {
    return fetchJson<AIHistoricalLearningReport>(`${BASE_URL}/learning/insights`);
  },

  async placePaperOrder(order: {
    symbol: string;
    direction: "BUY" | "SELL";
    entry_price: number;
    stop_loss: number;
    target: number;
    quantity: number;
    order_type?: "MARKET" | "LIMIT";
  }) {
    return fetchJson(`${BASE_URL}/trades/order`, {
      method: "POST",
      body: JSON.stringify(order)
    });
  },

  async closePaperPosition(positionId: string, exitPrice: number) {
    return fetchJson(`${BASE_URL}/trades/close/${positionId}?exit_price=${exitPrice}`, {
      method: "POST"
    });
  },

  async exitAllPositions(): Promise<PaperPosition[]> {
    return fetchJson<PaperPosition[]>(`${BASE_URL}/trades/exit-all`, {
      method: "POST"
    });
  },

  async getPaperTradeHistory(): Promise<PaperPosition[]> {
    return fetchJson<PaperPosition[]>(`${BASE_URL}/trades/history`, undefined, []);
  },

  async getBrokerFunds(): Promise<{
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
  }> {
    return fetchJson(`${BASE_URL}/broker/funds`);
  },

  async triggerAutoTrade(params?: {
    max_acceptable_loss?: number;
    max_loss_type?: 'AMOUNT' | 'PERCENT';
    profit_target?: number;
    max_capital?: number;
  }): Promise<{
    status: string;
    message: string;
    executed_count: number;
    executed: any[];
    max_loss_limit?: number;
    profit_target?: number;
    skipped_sample?: string[];
    evaluations?: any[];
  }> {
    return fetchJson<{
      status: string;
      message: string;
      executed_count: number;
      executed: any[];
      max_loss_limit?: number;
      skipped_sample?: string[];
      evaluations?: any[];
    }>(`${BASE_URL}/modes/trigger-auto-trade`, {
      method: "POST",
      body: params ? JSON.stringify(params) : undefined
    }, null, 60000);
  },

  async executeLiveOrder(order: {
    symbol: string;
    token: string;
    transaction_type: "BUY" | "SELL";
    order_type: "MARKET" | "LIMIT";
    product_type: "INTRADAY" | "DELIVERY";
    price: number;
    quantity: number;
    strategy_tag?: string;
  }): Promise<LiveOrderResponse> {
    return fetchJson<LiveOrderResponse>(`${BASE_URL}/broker/execute-order`, {
      method: "POST",
      body: JSON.stringify(order)
    });
  },

  async toggleEmergencyStop(active: boolean) {
    return fetchJson(`${BASE_URL}/risk/emergency-stop?active=${active}`, {
      method: "POST"
    });
  },

  // --- F&O (OPTIONS & SPREADS) ---
  async getFnoOptionChain(index: string = "NIFTY", expiry?: string): Promise<OptionChainResponse> {
    const qs = new URLSearchParams({ index });
    if (expiry) qs.set("expiry", expiry);
    return fetchJson<OptionChainResponse>(`${BASE_URL}/fno/chain?${qs.toString()}`);
  },

  async getFnoAiSpread(index: string = "NIFTY", expiry?: string): Promise<AISpreadSignal> {
    const qs = new URLSearchParams({ index });
    if (expiry) qs.set("expiry", expiry);
    return fetchJson<AISpreadSignal>(`${BASE_URL}/fno/ai-spread?${qs.toString()}`);
  },

  async getFnoSummary(): Promise<FnoSummary> {
    return fetchJson<FnoSummary>(`${BASE_URL}/fno/summary`);
  },

  async setFnoRiskLimit(params: { max_loss_inr: number; profit_target_inr?: number; auto_trade_active?: boolean; execution_mode?: "LIVE" | "PAPER"; max_capital_inr?: number }): Promise<FnoSummary> {
    return fetchJson<FnoSummary>(`${BASE_URL}/fno/risk-limit`, {
      method: "POST",
      body: JSON.stringify(params)
    });
  },

  async placeFnoSpreadOrder(order: {
    index_name: string;
    expiry: string;
    strategy_name: string;
    buy_symbol: string;
    sell_symbol: string;
    net_entry_premium: number;
    stop_loss_premium: number;
    target_premium: number;
    lots: number;
    lot_size: number;
  }): Promise<FnoPosition> {
    return fetchJson<FnoPosition>(`${BASE_URL}/fno/spread-order`, {
      method: "POST",
      body: JSON.stringify(order)
    });
  },

  async placeFnoSingleOrder(order: {
    symbol: string;
    direction: "BUY" | "SELL";
    entry_price: number;
    stop_loss: number;
    target: number;
    lots: number;
    lot_size: number;
  }): Promise<FnoPosition> {
    return fetchJson<FnoPosition>(`${BASE_URL}/fno/order`, {
      method: "POST",
      body: JSON.stringify(order)
    });
  },

  async closeFnoPosition(positionId: string, exitPrice?: number): Promise<FnoPosition> {
    const qs = exitPrice !== undefined ? `?exit_price=${exitPrice}` : "";
    return fetchJson<FnoPosition>(`${BASE_URL}/fno/close/${positionId}${qs}`, {
      method: "POST"
    });
  },

  async exitAllFnoPositions(): Promise<FnoPosition[]> {
    return fetchJson<FnoPosition[]>(`${BASE_URL}/fno/exit-all`, {
      method: "POST"
    });
  },

  async approveFnoRiskDay() {
    return fetchJson(`${BASE_URL}/fno/approve-risk-day`, { method: "POST" });
  },

  async triggerFnoAutoTrade(params?: { index_name?: string; max_loss_inr?: number; profit_target_inr?: number; max_capital_inr?: number; allow_risky_day?: boolean }) {
    return fetchJson<{ status: string; message: string; executed_count: number; summary: FnoSummary }>(`${BASE_URL}/fno/auto-trade`, {
      method: "POST",
      body: JSON.stringify(params || {})
    });
  }
};
