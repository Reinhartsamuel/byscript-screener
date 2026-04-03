'use client';

import { useEffect, useRef } from 'react';
import type { CandleBar } from '@/lib/api';

export interface SignalMarker {
  time: number; // epoch ms (openTime of the candle)
  type: 'bullish_cross' | 'bearish_cross';
}

interface Props {
  candles:  CandleBar[];
  emaFast:  number;
  emaSlow:  number;
  signals?: SignalMarker[];
}

// ─── EMA helpers ─────────────────────────────────────────────────────────────

function calcEma(closes: number[], period: number): (number | null)[] {
  if (closes.length < period) return closes.map(() => null);
  const k      = 2 / (period + 1);
  const result: (number | null)[] = [];

  // Seed with SMA of first `period` values
  let ema = closes.slice(0, period).reduce((s, v) => s + v, 0) / period;

  for (let i = 0; i < closes.length; i++) {
    if (i < period - 1) {
      result.push(null);
    } else if (i === period - 1) {
      result.push(ema);
    } else {
      ema = closes[i]! * k + ema * (1 - k);
      result.push(ema);
    }
  }
  return result;
}

// ─── Component ───────────────────────────────────────────────────────────────

export function CandleChart({ candles, emaFast, emaSlow, signals = [] }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    let chart: import('lightweight-charts').IChartApi;

    void (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import('lightweight-charts');

      if (!containerRef.current) return;

      chart = createChart(containerRef.current, {
        layout: {
          background: { type: ColorType.Solid, color: '#0d0d14' },
          textColor: '#94a3b8',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: '#1a1a2e', style: LineStyle.Solid },
          horzLines: { color: '#1a1a2e', style: LineStyle.Solid },
        },
        crosshair: { mode: CrosshairMode.Normal },
        timeScale: {
          timeVisible:    true,
          secondsVisible: false,
          borderColor:    '#1e293b',
        },
        rightPriceScale: { borderColor: '#1e293b' },
        width:  containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });

      // ── Candlestick series ────────────────────────────────────────────────
      const candleSeries = chart.addCandlestickSeries({
        upColor:        '#22c55e',
        downColor:      '#ef4444',
        borderUpColor:  '#22c55e',
        borderDownColor:'#ef4444',
        wickUpColor:    '#22c55e',
        wickDownColor:  '#ef4444',
      });

      candleSeries.setData(
        candles.map((c) => ({
          time:  Math.floor(c.openTime / 1000) as import('lightweight-charts').Time,
          open:  c.open,
          high:  c.high,
          low:   c.low,
          close: c.close,
        })),
      );

      // ── Signal markers ────────────────────────────────────────────────────
      if (signals.length > 0) {
        const markers = signals
          .map((s) => ({
            time:     Math.floor(s.time / 1000) as import('lightweight-charts').Time,
            position: s.type === 'bullish_cross' ? 'belowBar' : 'aboveBar',
            color:    s.type === 'bullish_cross' ? '#22c55e' : '#ef4444',
            shape:    s.type === 'bullish_cross' ? 'arrowUp'  : 'arrowDown',
            text:     s.type === 'bullish_cross' ? 'Bull'     : 'Bear',
          } as import('lightweight-charts').SeriesMarker<import('lightweight-charts').Time>))
          .sort((a, b) => (a.time as number) - (b.time as number));

        candleSeries.setMarkers(markers);
      }

      // ── EMA lines ─────────────────────────────────────────────────────────
      const closes    = candles.map((c) => c.close);
      const fastVals  = calcEma(closes, emaFast);
      const slowVals  = calcEma(closes, emaSlow);

      const fastSeries = chart.addLineSeries({
        color:       '#818cf8',
        lineWidth:   1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

      const slowSeries = chart.addLineSeries({
        color:       '#f59e0b',
        lineWidth:   1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

      fastSeries.setData(
        candles
          .map((c, i) => ({ time: Math.floor(c.openTime / 1000) as import('lightweight-charts').Time, value: fastVals[i] }))
          .filter((d): d is { time: import('lightweight-charts').Time; value: number } => d.value !== null),
      );

      slowSeries.setData(
        candles
          .map((c, i) => ({ time: Math.floor(c.openTime / 1000) as import('lightweight-charts').Time, value: slowVals[i] }))
          .filter((d): d is { time: import('lightweight-charts').Time; value: number } => d.value !== null),
      );

      chart.timeScale().fitContent();

      // ── Responsive resize ─────────────────────────────────────────────────
      const ro = new ResizeObserver(() => {
        if (containerRef.current && chart) {
          chart.applyOptions({
            width:  containerRef.current.clientWidth,
            height: containerRef.current.clientHeight,
          });
        }
      });
      ro.observe(containerRef.current);

      return () => ro.disconnect();
    })();

    return () => {
      chart?.remove();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, emaFast, emaSlow, signals]);

  return <div ref={containerRef} className="w-full h-full" />;
}
