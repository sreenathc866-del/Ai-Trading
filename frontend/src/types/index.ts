export interface StrategyPerformanceInsight {
  strategy_name: string;
  total_trades: number;
  win_rate: number;
  profit_factor: number;
  net_pnl: number;
  best_market_regime: string;
  worst_market_regime: string;
  recommended_action: string;
}

export interface RegimePerformance {
  regime: string;
  total_trades: number;
  win_rate: number;
  avg_pnl: number;
  success_index: number;
}

export interface AIHistoricalLearningReport {
  overall_health_score: number;
  top_performing_strategy: string;
  most_profitable_regime: string;
  key_findings: string[];
  adaptive_recommendations: string[];
  strategy_breakdown: StrategyPerformanceInsight[];
  regime_breakdown: RegimePerformance[];
  generated_at: string;
}

export type ExecutionMode = "MANUAL" | "APPROVAL" | "AUTOMATIC";

export interface TradingModeStatus {
  active_mode: ExecutionMode;
  is_automatic_enabled: boolean;
  disclaimer_acknowledged: boolean;
  daily_max_loss_limit: number;
  max_capital_allocation: number;
  safety_checks_passed: boolean;
  emergency_stop_ready: boolean;
  compliance_notes: string[];
  last_updated: string;
}

export interface PendingTradeApproval {
  signal_id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  quantity: number;
  entry_price: number;
  stop_loss: number;
  target: number;
  created_at: string;
}

export interface LiveOrderResponse {
  order_id: string;
  broker: string;
  status: string;
  symbol: string;
  quantity: number;
  filled_quantity: number;
  average_price: number;
  message: string;
  timestamp: string;
}

export interface BrokerConnectionStatus {
  broker_name: string;
  is_authenticated: boolean;
  client_code: string | null;
  last_ping: string;
  trading_mode: "PAPER" | "LIVE";
  rate_limit_remaining: number;
}

export interface BacktestTradeRecord {
  trade_id: number;
  symbol: string;
  direction: "BUY" | "SELL";
  entry_time: string;
  exit_time: string;
  entry_price: number;
  exit_price: number;
  quantity: number;
  stop_loss: number;
  target: number;
  gross_pnl: number;
  net_pnl: number;
  return_pct: number;
  exit_reason: string;
}

export interface BacktestPerformanceReport {
  symbol: string;
  strategy_name: string;
  timeframe: string;
  initial_capital: number;
  final_capital: number;
  net_profit: number;
  return_on_capital_pct: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
  profit_factor: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  avg_win_trade: number;
  avg_loss_trade: number;
  total_transaction_costs: number;
  trades: BacktestTradeRecord[];
}

export interface PaperPosition {
  id: string;
  symbol: string;
  direction: "BUY" | "SELL";
  quantity: number;
  entry_price: number;
  current_price: number;
  stop_loss: number;
  target: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  slippage_cost: number;
  brokerage_cost: number;
  status: "OPEN" | "CLOSED";
  segment?: "EQUITY" | "FNO";
  strategy_name?: string;
  exit_price?: number;
  realized_pnl?: number;
  exit_reason?: string;
  opened_at: string;
  closed_at?: string;
}

export interface PaperTradingSummary {
  virtual_capital: number;
  available_balance: number;
  invested_capital: number;
  today_realized_pnl: number;
  unrealized_pnl: number;
  open_positions: PaperPosition[];
  total_paper_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
}

export interface PositionSizingResult {
  symbol: string;
  direction: "BUY" | "SELL";
  entry_price: number;
  stop_loss: number;
  target: number;
  risk_per_unit: number;
  max_acceptable_risk: number;
  quantity: number;
  total_exposure: number;
  risk_reward_ratio: number;
  risk_percent: number;
  is_valid: boolean;
  rejection_reason: string | null;
}

export interface CircuitBreakerStatus {
  daily_drawdown_amount: number;
  daily_drawdown_pct: number;
  max_daily_loss_pct: number;
  is_circuit_breaker_triggered: boolean;
  emergency_stop_active: boolean;
  open_positions_count: number;
  max_open_positions: number;
  can_open_new_trade: boolean;
  reasons: string[];
}

export interface AISignalEvaluation {
  symbol: string;
  trend: "BULLISH" | "BEARISH" | "NEUTRAL";
  signal: "BUY" | "SELL" | "HOLD" | "WAIT" | "NO_TRADE";
  action: "EXECUTE_NOW" | "WAIT_FOR_ENTRY" | "PASS";
  entry_price: number;
  stop_loss: number;
  target: number;
  risk_reward_ratio: number;
  setup_quality_score: number;
  reasons: string[];
  invalidation_conditions: string[];
  market_condition: "TRENDING" | "CHOPPY" | "RANGE_BOUND" | "VOLATILE";
  ai_provider: string;
  timestamp: string;
}

export interface TechnicalIndicatorsData {
  rsi: number;
  ema_9: number;
  ema_20: number;
  ema_50: number;
  ema_200: number | null;
  atr: number;
  bb_upper: number;
  bb_lower: number;
  vwap: number;
}

export interface CandlestickPattern {
  pattern: string;
  bias: "BULLISH" | "BEARISH" | "NEUTRAL";
  strength: "HIGH" | "MEDIUM" | "LOW";
  description: string;
}

export interface MarketStructure {
  market_structure: string;
  recent_swing_high: number;
  recent_swing_low: number;
}

export interface SupportResistance {
  support_levels: number[];
  resistance_levels: number[];
}

export interface TechnicalAnalysisResponse {
  symbol: string;
  ltp: number;
  technical_bias: "BULLISH" | "BEARISH" | "NEUTRAL";
  alignment_score: number;
  indicators: TechnicalIndicatorsData;
  market_structure: MarketStructure;
  support_resistance: SupportResistance;
  candlestick_patterns: CandlestickPattern[];
  technical_reasons: string[];
}

export interface MarketOverviewData {
  market_status: "OPEN" | "CLOSED";
  market_trend: string;
  volatility: string;
  vix: number;
  nifty_50: {
    symbol: string;
    price: number;
    change: number;
    percent_change: number;
    trend: "BULLISH" | "BEARISH" | "NEUTRAL";
  };
  bank_nifty: {
    symbol: string;
    price: number;
    change: number;
    percent_change: number;
    trend: "BULLISH" | "BEARISH" | "NEUTRAL";
  };
  timestamp: string;
}

export interface StockQuote {
  symbol: string;
  token: string;
  exchange: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  change: number;
  percent_change: number;
  volume: number;
  trend: "BULLISH" | "BEARISH" | "NEUTRAL";
  updated_at: string;
}

export interface Candle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PortfolioSummary {
  totalCapital: number;
  availableBalance: number;
  investedAmount: number;
  todayPnl: number;
  todayPnlPercent: number;
  overallPnl: number;
  openPositionsCount: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  historicalWinRate: number;
  maxDrawdown: number;
}

export interface UserRiskSettings {
  riskPerTradePct: number;
  maxDailyLossPct: number;
  minRiskRewardRatio: number;
  maxOpenPositions: number;
  emergencyStop: boolean;
}

export interface OptionLegQuote {
  symbol: string;
  token: string;
  ltp: number;
  oi: number;
  change_pct: number;
}

export interface OptionChainRow {
  strike: number;
  is_atm: boolean;
  ce: OptionLegQuote;
  pe: OptionLegQuote;
}

export interface OptionChainResponse {
  index: string;
  spot: number;
  spot_change: number;
  spot_change_pct: number;
  atm_strike: number;
  lot_size: number;
  expiry: string;
  expiries: string[];
  is_live: boolean;
  rows: OptionChainRow[];
}

export interface AISpreadSignal {
  index: string;
  expiry: string;
  lot_size: number;
  spot: number;
  trend: string;
  setup_score: number;
  actionable: boolean;
  strategy_name: string;
  title: string;
  buy_leg: {
    symbol: string;
    token: string;
    strike: number;
    option_type: string;
    ltp: number;
  };
  sell_leg: {
    symbol: string;
    token: string;
    strike: number;
    option_type: string;
    ltp: number;
  };
  net_entry_premium: number;
  stop_loss_premium: number;
  target_premium: number;
  net_cost_inr: number;
  estimated_charges: number;
  risk_inr: number;
  reward_inr: number;
  risk_reward: number;
  reasons: string[];
}

export interface FnoPosition {
  id: string;
  symbol: string;
  underlying: string;
  expiry: string;
  buy_symbol: string;
  sell_symbol?: string | null;
  direction: "BUY" | "SELL";
  lots: number;
  lot_size: number;
  quantity: number;
  legs: number;
  entry_price: number;
  current_price: number;
  stop_loss: number;
  target: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  brokerage_cost: number;
  status: "OPEN" | "CLOSED";
  segment: "FNO";
  strategy_name: string;
  exit_price?: number | null;
  realized_pnl?: number | null;
  exit_reason?: string | null;
  opened_at: string;
  closed_at?: string | null;
}

export interface FnoSummary {
  open_positions: FnoPosition[];
  closed_trades: FnoPosition[];
  today_realized_pnl: number;
  unrealized_pnl: number;
  total_m2m: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
  max_loss_inr: number;
  profit_target_inr: number;
  max_capital_inr?: number;
  locked_for_day: boolean;
  lock_reason?: string | null;
  auto_trade_active: boolean;
  last_auto_message: string;
  execution_mode?: "LIVE" | "PAPER";
  day_risk?: {
    is_high_risk: boolean;
    approved_today: boolean;
    risk_tags: string[];
    reason: string;
    date: string;
  };
}
