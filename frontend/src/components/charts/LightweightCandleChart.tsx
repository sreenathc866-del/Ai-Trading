import React, { useEffect, useRef } from 'react';
import { createChart, CandlestickSeries } from 'lightweight-charts';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { Candle } from '../../types';

interface LightweightCandleChartProps {
  symbol: string;
  candles: Candle[];
}

export const LightweightCandleChart: React.FC<LightweightCandleChartProps> = ({ symbol, candles }) => {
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
    <div className="w-full bg-[#151922] border border-[#232936] rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm tracking-wide text-white">{symbol}</span>
          <span className="text-xs text-gray-400 bg-gray-800/60 px-2 py-0.5 rounded">15m</span>
        </div>
        <div className="text-xs text-gray-500 font-mono">
          TradingView Lightweight Charts v5
        </div>
      </div>
      <div ref={chartContainerRef} className="w-full h-[340px] rounded overflow-hidden" />
    </div>
  );
};
