'use client';

import { useEffect, useRef } from 'react';
import type { CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { calcEma, calcRsi, calcBB } from '@/lib/indicators';

export interface SignalMarker {
  time: number;
  type: 'bullish_cross' | 'bearish_cross';
}

export interface HoverData {
  bar:  CandleBar;
  time: number; // unix seconds
  emas: Array<{ period: number; color: string; value: number | null }>;
  rsi:  number | null;
  bb:   { upper: number | null; middle: number | null; lower: number | null } | null;
}

interface Props {
  candles:          CandleBar[];
  indicators:       ActiveIndicators;
  signals?:         SignalMarker[];
  timezone?:        string;
  fitTrigger?:      number;
  visibleRangeSec?: { from: number; to: number } | null;
  onCrosshairMove?: (data: HoverData | null) => void;
}

type LWTime   = import('lightweight-charts').Time;
type IChartApi = import('lightweight-charts').IChartApi;

function makeTimeFormatter(timezone: string) {
  return (time: import('lightweight-charts').BusinessDay | import('lightweight-charts').UTCTimestamp): string => {
    if (typeof time !== 'number') return '';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date((time as number) * 1000));
  };
}

export function CandleChart({
  candles,
  indicators,
  signals           = [],
  timezone          = 'UTC',
  fitTrigger        = 0,
  visibleRangeSec   = null,
  onCrosshairMove,
}: Props) {
  const containerRef    = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const chartRef        = useRef<IChartApi | undefined>(undefined);
  const rsiChartRef     = useRef<IChartApi | undefined>(undefined);

  const rsiActive = indicators.some((i) => i.type === 'rsi');

  // ── Main effect ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    let roCleanup: (() => void) | undefined;

    void (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import('lightweight-charts');
      if (!containerRef.current) return;

      chartRef.current = createChart(containerRef.current, {
        layout:          { background: { type: ColorType.Solid, color: '#0d0d14' }, textColor: '#94a3b8', fontSize: 11 },
        grid:            { vertLines: { color: '#1a1a2e', style: LineStyle.Solid }, horzLines: { color: '#1a1a2e', style: LineStyle.Solid } },
        crosshair:       { mode: CrosshairMode.Normal },
        timeScale:       { timeVisible: true, secondsVisible: false, borderColor: '#1e293b' },
        rightPriceScale: { borderColor: '#1e293b' },
        localization:    { timeFormatter: makeTimeFormatter(timezone) },
        width:  containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });

      const chart = chartRef.current;

      // ── Candles ───────────────────────────────────────────────────────────
      const candleSeries = chart.addCandlestickSeries({
        upColor: '#22c55e', downColor: '#ef4444',
        borderUpColor: '#22c55e', borderDownColor: '#ef4444',
        wickUpColor: '#22c55e', wickDownColor: '#ef4444',
      });

      const times = candles.map((c) => Math.floor(c.openTime / 1000) as LWTime);
      const timeToIdx = new Map(candles.map((c, i) => [Math.floor(c.openTime / 1000), i]));

      candleSeries.setData(candles.map((c, i) => ({ time: times[i]!, open: c.open, high: c.high, low: c.low, close: c.close })));

      // ── Signals ───────────────────────────────────────────────────────────
      if (signals.length > 0) {
        candleSeries.setMarkers(
          signals.map((s) => ({
            time:     Math.floor(s.time / 1000) as LWTime,
            position: s.type === 'bullish_cross' ? 'belowBar' : 'aboveBar',
            color:    s.type === 'bullish_cross' ? '#22c55e' : '#ef4444',
            shape:    s.type === 'bullish_cross' ? 'arrowUp'  : 'arrowDown',
            text:     s.type === 'bullish_cross' ? 'Bull'     : 'Bear',
          } as import('lightweight-charts').SeriesMarker<LWTime>))
          .sort((a, b) => (a.time as number) - (b.time as number)),
        );
      }

      // ── Indicators ────────────────────────────────────────────────────────
      const closes = candles.map((c) => c.close);

      const filterNull = <T,>(arr: (T | null)[], mapFn: (v: T, i: number) => { time: LWTime; value: T }) =>
        arr.map((v, i) => (v !== null ? mapFn(v, i) : null))
           .filter((d): d is { time: LWTime; value: T } => d !== null);

      // Cache for crosshair
      const emaCache: Array<{ period: number; color: string; values: (number | null)[] }> = [];
      let bbCache: { upper: (number | null)[]; middle: (number | null)[]; lower: (number | null)[] } | null = null;

      for (const ind of indicators) {
        if (ind.type === 'ema') {
          const vals = calcEma(closes, ind.period);
          emaCache.push({ period: ind.period, color: ind.color, values: vals });
          chart.addLineSeries({ color: ind.color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
               .setData(filterNull(vals, (v, i) => ({ time: times[i]!, value: v })));
        }
        if (ind.type === 'volume') {
          const vs = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'volume' });
          vs.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
          vs.setData(candles.map((c, i) => ({ time: times[i]!, value: c.volume, color: c.close >= c.open ? '#22c55e44' : '#ef444444' })));
        }
        if (ind.type === 'bb') {
          bbCache = calcBB(closes, ind.period, ind.stdDev);
          const base = { lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
          const mk   = (v: (number | null)[]) => filterNull(v, (x, i) => ({ time: times[i]!, value: x }));
          chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mk(bbCache.upper));
          chart.addLineSeries({ ...base, color: '#ffffff22' }).setData(mk(bbCache.middle));
          chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mk(bbCache.lower));
        }
      }

      chart.timeScale().fitContent();

      // ── RSI sub-pane ──────────────────────────────────────────────────────
      const rsiInd    = indicators.find((i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi');
      const rsiValues = rsiInd ? calcRsi(closes, rsiInd.period) : ([] as (number | null)[]);

      if (rsiInd && rsiContainerRef.current) {
        rsiChartRef.current = createChart(rsiContainerRef.current, {
          layout:          { background: { type: ColorType.Solid, color: '#0d0d14' }, textColor: '#94a3b8', fontSize: 10 },
          grid:            { vertLines: { color: '#1a1a2e', style: LineStyle.Solid }, horzLines: { color: '#1a1a2e', style: LineStyle.Solid } },
          crosshair:       { mode: CrosshairMode.Normal },
          timeScale:       { timeVisible: true, secondsVisible: false, borderColor: '#1e293b', visible: false },
          rightPriceScale: { borderColor: '#1e293b', scaleMargins: { top: 0.1, bottom: 0.1 } },
          localization:    { timeFormatter: makeTimeFormatter(timezone) },
          width:  rsiContainerRef.current.clientWidth,
          height: rsiContainerRef.current.clientHeight,
        });
        const rc  = rsiChartRef.current;
        const rs  = rc.addLineSeries({ color: '#a78bfa', lineWidth: 1, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true });
        rs.setData(filterNull(rsiValues, (v, i) => ({ time: times[i]!, value: v })));
        rs.createPriceLine({ price: 70, color: '#ef444488', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        rs.createPriceLine({ price: 30, color: '#22c55e88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        rc.timeScale().fitContent();

        let syncing = false;
        chart.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (syncing || !r) return; syncing = true; rc.timeScale().setVisibleLogicalRange(r); syncing = false; });
        rc.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (syncing || !r) return; syncing = true; chart.timeScale().setVisibleLogicalRange(r); syncing = false; });
      }

      // ── Crosshair ─────────────────────────────────────────────────────────
      if (onCrosshairMove) {
        chart.subscribeCrosshairMove((param) => {
          if (!param.point || !param.time) { onCrosshairMove(null); return; }
          const t   = param.time as number;
          const idx = timeToIdx.get(t) ?? -1;
          if (idx < 0 || !candles[idx]) { onCrosshairMove(null); return; }
          onCrosshairMove({
            bar:  candles[idx]!,
            time: t,
            emas: emaCache.map((e) => ({ period: e.period, color: e.color, value: e.values[idx] ?? null })),
            rsi:  rsiValues[idx] ?? null,
            bb:   bbCache ? { upper: bbCache.upper[idx] ?? null, middle: bbCache.middle[idx] ?? null, lower: bbCache.lower[idx] ?? null } : null,
          });
        });
      }

      // ── Resize ────────────────────────────────────────────────────────────
      const wrapper = containerRef.current?.parentElement;
      if (wrapper) {
        const ro = new ResizeObserver(() => {
          if (containerRef.current)    chartRef.current?.applyOptions({ width: containerRef.current.clientWidth, height: containerRef.current.clientHeight });
          if (rsiContainerRef.current) rsiChartRef.current?.applyOptions({ width: rsiContainerRef.current.clientWidth, height: rsiContainerRef.current.clientHeight });
        });
        ro.observe(wrapper);
        roCleanup = () => ro.disconnect();
      }
    })();

    return () => {
      chartRef.current?.remove();    chartRef.current    = undefined;
      rsiChartRef.current?.remove(); rsiChartRef.current = undefined;
      roCleanup?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, indicators, signals]);

  // ── Timezone (no recreate) ──────────────────────────────────────────────────
  useEffect(() => {
    const fmt = { timeFormatter: makeTimeFormatter(timezone) };
    chartRef.current?.applyOptions({ localization: fmt });
    rsiChartRef.current?.applyOptions({ localization: fmt });
  }, [timezone]);

  // ── Fit trigger ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (fitTrigger > 0) {
      chartRef.current?.timeScale().fitContent();
      rsiChartRef.current?.timeScale().fitContent();
    }
  }, [fitTrigger]);

  // ── Visible range preset ────────────────────────────────────────────────────
  useEffect(() => {
    if (visibleRangeSec) {
      chartRef.current?.timeScale().setVisibleRange({ from: visibleRangeSec.from as LWTime, to: visibleRangeSec.to as LWTime });
      rsiChartRef.current?.timeScale().setVisibleRange({ from: visibleRangeSec.from as LWTime, to: visibleRangeSec.to as LWTime });
    }
  }, [visibleRangeSec]);

  return (
    <div className="w-full h-full flex flex-col">
      <div ref={containerRef}    style={{ flex: rsiActive ? '1 1 75%' : '1 1 100%' }} />
      {rsiActive && <div ref={rsiContainerRef} style={{ flex: '0 0 25%' }} className="border-t border-[#1a1a2e]" />}
    </div>
  );
}
