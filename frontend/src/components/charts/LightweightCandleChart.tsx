import React, { useEffect, useRef } from 'react';
import { createChart, CandlestickSeries, LineStyle } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, IPriceLine } from 'lightweight-charts';
import { ArrowLeft, TrendingUp, TrendingDown, Target, ShieldAlert } from 'lucide-react';
import type { Candle } from '../../types';

export interface ChartSetupLevels {
  source: 'TRADE' | 'AI_SIGNAL';
  direction?: string;
  quantity?: number;
  entryPrice?: number;
  currentOrExitPrice?: number;
  stopLoss?: number;
  target?: number;
  aiStopLoss?: number;
  aiTarget?: number;
  status?: string;
  pnl?: number;
  exitReason?: string;
}

interface LightweightCandleChartProps {
  symbol: string;
  candles: Candle[];
  timeframe?: string;
  onTimeframeChange?: (tf: string) => void;
  isLoading?: boolean;
  setupLevels?: ChartSetupLevels | null;
  onBack?: () => void;
}

const TIMEFRAMES = [
  { label: '1m', value: 'ONE_MINUTE' },
  { label: '3m', value: 'THREE_MINUTE' },
  { label: '5m', value: 'FIVE_MINUTE' },
  { label: '10m', value: 'TEN_MINUTE' },
  { label: '15m', value: 'FIFTEEN_MINUTE' },
  { label: '30m', value: 'THIRTY_MINUTE' },
  { label: '1h', value: 'ONE_HOUR' },
  { label: '1D', value: 'ONE_DAY' },
];

export const LightweightCandleChart: React.FC<LightweightCandleChartProps> = ({ 
  symbol, 
  candles, 
  timeframe = 'FIFTEEN_MINUTE',
  onTimeframeChange,
  isLoading = false,
  setupLevels = null,
  onBack
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Create TradingView Lightweight Chart
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: 360,
      layout: {
        background: { color: '#0F131A' },
        textColor: '#8E9BAE',
      },
      grid: {
        vertLines: { color: '#1B212D' },
        horzLines: { color: '#1B212D' },
      },
      crosshair: {
        vertLine: { color: '#3B82F6', width: 1, style: 3 },
        horzLine: { color: '#3B82F6', width: 1, style: 3 },
      },
      timeScale: {
        borderColor: '#232936',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });

    chartRef.current = chart;
    seriesRef.current = candleSeries;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      priceLinesRef.current = [];
      chart.remove();
    };
  }, []);

  // Update chart data whenever candles prop changes
  useEffect(() => {
    if (!seriesRef.current || !candles || candles.length === 0) return;

    try {
      const validData: { time: any; open: number; high: number; low: number; close: number }[] = [];
      const seenTimes = new Set<number>();

      // Sort candles by timestamp first
      const sortedCandles = [...candles].sort((a, b) => {
        const timeA = new Date(a.timestamp).getTime();
        const timeB = new Date(b.timestamp).getTime();
        return timeA - timeB;
      });

      for (const c of sortedCandles) {
        let t = Math.floor(new Date(c.timestamp).getTime() / 1000);
        if (isNaN(t) || t <= 0) continue;

        // Lightweight Charts requires strictly ascending time; deduplicate if on same second
        if (!seenTimes.has(t)) {
          seenTimes.add(t);
          validData.push({
            time: t as any,
            open: Number(c.open),
            high: Number(c.high),
            low: Number(c.low),
            close: Number(c.close),
          });
        }
      }

      if (validData.length > 0) {
        seriesRef.current.setData(validData);
        chartRef.current?.timeScale().fitContent();
      }
    } catch (err) {
      console.warn("Chart data rendering error caught:", err);
    }
  }, [candles]);

  // Draw Entry, Stop-Loss, Target, and Exit setup price lines on the candlestick series
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    // Clear previous price lines
    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // ignore if already removed
      }
    }
    priceLinesRef.current = [];

    if (!setupLevels) return;

    const createdLines: IPriceLine[] = [];
    const dirLabel = setupLevels.direction ? `${setupLevels.direction} ` : '';

    // 1. Entry Price Line
    if (setupLevels.entryPrice && setupLevels.entryPrice > 0) {
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.entryPrice,
          color: '#3B82F6',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: setupLevels.source === 'TRADE' ? `${dirLabel}ENTRY` : `AI ${dirLabel}ENTRY`,
        })
      );
    }

    // 2. Closed Trade Exit Price Line
    if (
      setupLevels.source === 'TRADE' &&
      setupLevels.status === 'CLOSED' &&
      setupLevels.currentOrExitPrice &&
      setupLevels.currentOrExitPrice > 0
    ) {
      const pnlVal = setupLevels.pnl ?? 0;
      const pnlSign = pnlVal >= 0 ? '+' : '';
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.currentOrExitPrice,
          color: pnlVal >= 0 ? '#10B981' : '#F59E0B',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `EXIT (${pnlSign}₹${pnlVal.toFixed(2)})`,
        })
      );
    }

    // 3. Stop-Loss Line (Trade SL or fallback AI SL)
    if (setupLevels.stopLoss && setupLevels.stopLoss > 0) {
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.stopLoss,
          color: '#EF4444',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'STOP LOSS',
        })
      );
    } else if (setupLevels.aiStopLoss && setupLevels.aiStopLoss > 0) {
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.aiStopLoss,
          color: '#EF4444',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'AI SL',
        })
      );
    }

    // 4. Target Line (Trade Target or fallback AI Target)
    if (setupLevels.target && setupLevels.target > 0) {
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.target,
          color: '#10B981',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'TARGET',
        })
      );
    } else if (setupLevels.aiTarget && setupLevels.aiTarget > 0) {
      createdLines.push(
        series.createPriceLine({
          price: setupLevels.aiTarget,
          color: '#10B981',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'AI TARGET',
        })
      );
    }

    priceLinesRef.current = createdLines;
  }, [setupLevels, candles]);

  const effectiveSl = setupLevels?.stopLoss && setupLevels.stopLoss > 0
    ? setupLevels.stopLoss
    : setupLevels?.aiStopLoss || 0;
  const effectiveTarget = setupLevels?.target && setupLevels.target > 0
    ? setupLevels.target
    : setupLevels?.aiTarget || 0;
  const isTrade = setupLevels?.source === 'TRADE';
  const isProfit = (setupLevels?.pnl ?? 0) >= 0;

  return (
    <div className="w-full bg-[#151922] border border-[#232936] rounded-xl p-3 sm:p-4 space-y-3">
      {/* Top Header with Back button, Symbol, Timeframe Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0E121A] hover:bg-gray-800 border border-[#232936] text-xs font-semibold text-gray-300 hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <span className="font-bold text-base tracking-wide text-white">{symbol}</span>
          {setupLevels?.direction && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
              setupLevels.direction === 'BUY'
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
            }`}>
              {isTrade ? `${setupLevels.direction}${setupLevels.quantity ? ` • ${setupLevels.quantity} Qty` : ''}` : `AI ${setupLevels.direction}`}
            </span>
          )}
          {isTrade && setupLevels?.status && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              setupLevels.status === 'OPEN'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                : 'bg-gray-800 text-gray-300 border border-gray-700'
            }`}>
              {setupLevels.status}
            </span>
          )}
          {isLoading && (
            <span className="text-[11px] text-blue-400 animate-pulse">Loading candles...</span>
          )}
        </div>

        {/* Timeframe Switcher Buttons */}
        <div className="flex items-center gap-1 bg-[#0E121A] border border-[#232936] p-1 rounded-lg overflow-x-auto scrollbar-none">
          {TIMEFRAMES.map((tf) => {
            const isSelected = timeframe === tf.value;
            return (
              <button
                key={tf.value}
                onClick={() => onTimeframeChange && onTimeframeChange(tf.value)}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Trade / AI Setup Levels Strip */}
      {setupLevels && (setupLevels.entryPrice || 0) > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#0E121A] border border-[#232936] rounded-lg p-2.5 text-xs">
          <div>
            <span className="text-[10px] uppercase text-gray-500 block font-semibold">
              {isTrade ? 'Entry Price' : 'AI Entry'}
            </span>
            <span className="font-mono font-bold text-blue-400">
              ₹{(setupLevels.entryPrice || 0).toFixed(2)}
            </span>
          </div>

          {isTrade && (setupLevels.currentOrExitPrice || 0) > 0 && (
            <div>
              <span className="text-[10px] uppercase text-gray-500 block font-semibold">
                {setupLevels.status === 'CLOSED' ? 'Exit Price' : 'Current LTP'}
              </span>
              <span className="font-mono font-bold text-white">
                ₹{(setupLevels.currentOrExitPrice || 0).toFixed(2)}
              </span>
            </div>
          )}

          <div>
            <span className="text-[10px] uppercase text-gray-500 flex items-center gap-1 font-semibold">
              <ShieldAlert className="w-3 h-3 text-rose-400" />
              {setupLevels.stopLoss && setupLevels.stopLoss > 0 ? 'Stop Loss' : 'AI Stop Loss'}
            </span>
            <span className="font-mono font-bold text-rose-400">
              {effectiveSl > 0 ? `₹${effectiveSl.toFixed(2)}` : '--'}
            </span>
          </div>

          <div>
            <span className="text-[10px] uppercase text-gray-500 flex items-center gap-1 font-semibold">
              <Target className="w-3 h-3 text-emerald-400" />
              {setupLevels.target && setupLevels.target > 0 ? 'Target' : 'AI Target'}
            </span>
            <span className="font-mono font-bold text-emerald-400">
              {effectiveTarget > 0 ? `₹${effectiveTarget.toFixed(2)}` : '--'}
            </span>
          </div>

          {isTrade && typeof setupLevels.pnl === 'number' && (
            <div>
              <span className="text-[10px] uppercase text-gray-500 block font-semibold">
                {setupLevels.status === 'CLOSED' ? 'Realized P&L' : 'Live P&L'}
              </span>
              <span className={`font-mono font-bold flex items-center gap-1 ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                {isProfit ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                {isProfit ? '+' : ''}₹{setupLevels.pnl.toFixed(2)}
              </span>
            </div>
          )}
        </div>
      )}

      <div ref={chartContainerRef} className="w-full h-[360px] rounded overflow-hidden" />
    </div>
  );
};
