'use client';

import { useEffect, useRef } from 'react';
import type { CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { calcEma, calcRsi, calcBB } from '@/lib/indicators';

export interface SignalMarker {
  time: number; // epoch ms (openTime of the candle)
  type: 'bullish_cross' | 'bearish_cross';
}

interface Props {
  candles:    CandleBar[];
  indicators: ActiveIndicators;
  signals?:   SignalMarker[];
}

type LWTime = import('lightweight-charts').Time;

export function CandleChart({ candles, indicators, signals = [] }: Props) {
  const containerRef    = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);

  const rsiActive = indicators.some((i) => i.type === 'rsi');

  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    let chart:     import('lightweight-charts').IChartApi | undefined;
    let rsiChart:  import('lightweight-charts').IChartApi | undefined;
    let roCleanup: (() => void) | undefined;

    void (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import('lightweight-charts');

      if (!containerRef.current) return;

      // ── Main chart ────────────────────────────────────────────────────────
      chart = createChart(containerRef.current, {
        layout: {
          background: { type: ColorType.Solid, color: '#0d0d14' },
          textColor:  '#94a3b8',
          fontSize:   11,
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
        upColor:         '#22c55e',
        downColor:       '#ef4444',
        borderUpColor:   '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor:     '#22c55e',
        wickDownColor:   '#ef4444',
      });

      const times = candles.map((c) => Math.floor(c.openTime / 1000) as LWTime);

      candleSeries.setData(
        candles.map((c, i) => ({
          time:  times[i]!,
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
            time:     Math.floor(s.time / 1000) as LWTime,
            position: s.type === 'bullish_cross' ? 'belowBar' : 'aboveBar',
            color:    s.type === 'bullish_cross' ? '#22c55e' : '#ef4444',
            shape:    s.type === 'bullish_cross' ? 'arrowUp'  : 'arrowDown',
            text:     s.type === 'bullish_cross' ? 'Bull'     : 'Bear',
          } as import('lightweight-charts').SeriesMarker<LWTime>))
          .sort((a, b) => (a.time as number) - (b.time as number));

        candleSeries.setMarkers(markers);
      }

      // ── Overlay indicator loop ────────────────────────────────────────────
      const closes = candles.map((c) => c.close);

      const filterNull = <T,>(
        arr: (T | null)[],
        mapFn: (v: T, i: number) => { time: LWTime; value: T },
      ) => arr
        .map((v, i) => (v !== null ? mapFn(v, i) : null))
        .filter((d): d is { time: LWTime; value: T } => d !== null);

      for (const ind of indicators) {
        if (ind.type === 'ema') {
          const vals   = calcEma(closes, ind.period);
          const series = chart.addLineSeries({
            color:                  ind.color,
            lineWidth:              1,
            priceLineVisible:       false,
            lastValueVisible:       false,
            crosshairMarkerVisible: false,
          });
          series.setData(
            filterNull(vals, (v, i) => ({ time: times[i]!, value: v })),
          );
        }

        if (ind.type === 'volume') {
          const volSeries = chart.addHistogramSeries({
            priceFormat:  { type: 'volume' },
            priceScaleId: 'volume',
          });
          volSeries.priceScale().applyOptions({
            scaleMargins: { top: 0.8, bottom: 0 },
          });
          volSeries.setData(
            candles.map((c, i) => ({
              time:  times[i]!,
              value: c.volume,
              color: c.close >= c.open ? '#22c55e44' : '#ef444444',
            })),
          );
        }

        if (ind.type === 'bb') {
          const { upper, middle, lower } = calcBB(closes, ind.period, ind.stdDev);
          const commonOpts = {
            lineWidth:              1 as const,
            priceLineVisible:       false,
            lastValueVisible:       false,
            crosshairMarkerVisible: false,
          };
          const mkData = (vals: (number | null)[]) =>
            filterNull(vals, (v, i) => ({ time: times[i]!, value: v }));

          chart.addLineSeries({ ...commonOpts, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mkData(upper));
          chart.addLineSeries({ ...commonOpts, color: '#ffffff22' }).setData(mkData(middle));
          chart.addLineSeries({ ...commonOpts, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mkData(lower));
        }
      }

      chart.timeScale().fitContent();

      // ── RSI sub-pane ──────────────────────────────────────────────────────
      const rsiInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi',
      );

      if (rsiInd && rsiContainerRef.current) {
        rsiChart = createChart(rsiContainerRef.current, {
          layout: {
            background: { type: ColorType.Solid, color: '#0d0d14' },
            textColor:  '#94a3b8',
            fontSize:   10,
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
            visible:        false,
          },
          rightPriceScale: {
            borderColor:  '#1e293b',
            scaleMargins: { top: 0.1, bottom: 0.1 },
          },
          width:  rsiContainerRef.current.clientWidth,
          height: rsiContainerRef.current.clientHeight,
        });

        const rsiVals   = calcRsi(closes, rsiInd.period);
        const rsiSeries = rsiChart.addLineSeries({
          color:                  '#a78bfa',
          lineWidth:              1,
          priceLineVisible:       false,
          lastValueVisible:       true,
          crosshairMarkerVisible: true,
        });
        rsiSeries.setData(
          filterNull(rsiVals, (v, i) => ({ time: times[i]!, value: v })),
        );
        rsiSeries.createPriceLine({ price: 70, color: '#ef444488', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        rsiSeries.createPriceLine({ price: 30, color: '#22c55e88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });

        rsiChart.timeScale().fitContent();

        // Bidirectional time-scale sync
        let syncing = false;
        chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range || !rsiChart) return;
          syncing = true;
          rsiChart.timeScale().setVisibleLogicalRange(range);
          syncing = false;
        });
        rsiChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range || !chart) return;
          syncing = true;
          chart.timeScale().setVisibleLogicalRange(range);
          syncing = false;
        });
      }

      // ── Responsive resize ─────────────────────────────────────────────────
      const wrapper = containerRef.current?.parentElement;
      if (wrapper) {
        const ro = new ResizeObserver(() => {
          if (containerRef.current && chart) {
            chart.applyOptions({
              width:  containerRef.current.clientWidth,
              height: containerRef.current.clientHeight,
            });
          }
          if (rsiContainerRef.current && rsiChart) {
            rsiChart.applyOptions({
              width:  rsiContainerRef.current.clientWidth,
              height: rsiContainerRef.current.clientHeight,
            });
          }
        });
        ro.observe(wrapper);
        roCleanup = () => ro.disconnect();
      }
    })();

    return () => {
      chart?.remove();
      rsiChart?.remove();
      roCleanup?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, indicators, signals]);

  return (
    <div className="w-full h-full flex flex-col">
      <div ref={containerRef} style={{ flex: rsiActive ? '1 1 75%' : '1 1 100%' }} />
      {rsiActive && (
        <div
          ref={rsiContainerRef}
          style={{ flex: '0 0 25%' }}
          className="border-t border-[#1a1a2e]"
        />
      )}
    </div>
  );
}
