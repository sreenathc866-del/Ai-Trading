import React, { useEffect, useRef } from 'react';
import { createChart, CandlestickSeries } from 'lightweight-charts';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { Candle } from '../../types';

interface LightweightCandleChartProps {
  symbol: string;
  candles: Candle[];
  timeframe?: string;
  onTimeframeChange?: (tf: string) => void;
  isLoading?: boolean;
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
  isLoading = false
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Create TradingView Lightweight Chart
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: 340,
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

  return (
    <div className="w-full bg-[#151922] border border-[#232936] rounded-xl p-4 space-y-3">
      {/* Top Header with Symbol, Timeframe Buttons, and Provider info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#232936] pb-3">
        <div className="flex items-center gap-3">
          <span className="font-bold text-base tracking-wide text-white">{symbol}</span>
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

        <div className="hidden md:block text-xs text-gray-500 font-mono">
          TradingView Lightweight Charts v5
        </div>
      </div>

      <div ref={chartContainerRef} className="w-full h-[340px] rounded overflow-hidden" />
    </div>
  );
};
