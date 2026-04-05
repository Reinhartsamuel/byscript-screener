'use client';

import { useEffect, useRef } from 'react';
import type { CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { calcEma, calcRsi, calcBB } from '@/lib/indicators';

// Type alias for the saved viewport range (avoids importing the branded Logical type at module level)
type SavedRange = import('lightweight-charts').LogicalRange | null;

interface Props {
  candles:           CandleBar[];
  indicators:        ActiveIndicators;
  timezone?:         string;   // IANA timezone, e.g. 'UTC', 'Asia/Jakarta'
  fitTrigger?:       number;   // increment to call fitContent() without recreating chart
  onCrosshairMove?:  (candle: CandleBar | null) => void;
}

type LWTime    = import('lightweight-charts').Time;
type IChartApi = import('lightweight-charts').IChartApi;

function makeTimeFormatter(timezone: string) {
  return (time: import('lightweight-charts').BusinessDay | import('lightweight-charts').UTCTimestamp): string => {
    if (typeof time !== 'number') return '';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      month:    'short',
      day:      'numeric',
      hour:     '2-digit',
      minute:   '2-digit',
      hour12:   false,
    }).format(new Date((time as number) * 1000));
  };
}

function makeTickMarkFormatter(timezone: string) {
  return (time: import('lightweight-charts').UTCTimestamp): string => {
    const d = new Date((time as number) * 1000);
    // Show date when the tick crosses a day boundary, otherwise just HH:MM
    const timeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour:     '2-digit',
      minute:   '2-digit',
      hour12:   false,
    }).format(d);
    const dateStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      month:    'short',
      day:      'numeric',
    }).format(d);
    // If it's midnight (00:00) in the selected timezone, show the date instead
    if (timeStr === '00:00') return dateStr;
    return timeStr;
  };
}

export function CandleChart({
  candles,
  indicators,
  timezone         = 'UTC',
  fitTrigger       = 0,
  onCrosshairMove,
}: Props) {
  const containerRef    = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const chartRef        = useRef<IChartApi | undefined>(undefined);
  const rsiChartRef     = useRef<IChartApi | undefined>(undefined);

  // Keep callback ref fresh — avoids stale closures inside the chart subscription
  const crosshairCbRef = useRef(onCrosshairMove);
  crosshairCbRef.current = onCrosshairMove;

  // Saved viewport range — restored after chart recreation so panning/zooming survives indicator changes
  const savedRangeRef   = useRef<SavedRange>(null);
  // Key of the last rendered candle dataset — detect symbol / timeframe switches
  const lastCandleKeyRef = useRef<number>(0);

  const rsiActive = indicators.some((i) => i.type === 'rsi');

  // ── Main effect: create / destroy chart on data or indicator change ──────────
  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    let roCleanup: (() => void) | undefined;

    void (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import('lightweight-charts');

      if (!containerRef.current) return;

      // ── Detect dataset change (new symbol / timeframe) ────────────────────
      const firstCandleTime = candles[0]?.openTime ?? 0;
      const isNewDataset    = firstCandleTime !== lastCandleKeyRef.current;
      if (isNewDataset) {
        lastCandleKeyRef.current = firstCandleTime;
        savedRangeRef.current    = null; // discard stale viewport from previous dataset
      }

      // ── Create chart ──────────────────────────────────────────────────────
      chartRef.current = createChart(containerRef.current, {
        layout: {
          background: { type: ColorType.Solid, color: '#0d0d14' },
          textColor:  '#94a3b8',
          fontSize:   11,
        },
        grid: {
          vertLines: { color: '#1a1a2e', style: LineStyle.Solid },
          horzLines: { color: '#1a1a2e', style: LineStyle.Solid },
        },
        crosshair:  { mode: CrosshairMode.Normal },
        timeScale: {
          timeVisible:       true,
          secondsVisible:    false,
          borderColor:       '#1e293b',
          tickMarkFormatter: makeTickMarkFormatter(timezone),
        },
        rightPriceScale: { borderColor: '#1e293b' },
        localization: { timeFormatter: makeTimeFormatter(timezone) },
        width:  containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });

      const chart = chartRef.current;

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

      console.log('setting chart data:', candles.length, 'bars, first:', times[0], 'last:', times[times.length - 1]);
      candleSeries.setData(
        candles.map((c, i) => ({
          time:  times[i]!,
          open:  c.open,
          high:  c.high,
          low:   c.low,
          close: c.close,
        })),
      );

      // ── Overlay indicators ────────────────────────────────────────────────
      const closes = candles.map((c) => c.close);

      const filterNull = <T,>(
        arr: (T | null)[],
        mapFn: (v: T, i: number) => { time: LWTime; value: T },
      ) => arr
        .map((v, i) => (v !== null ? mapFn(v, i) : null))
        .filter((d): d is { time: LWTime; value: T } => d !== null);

      for (const ind of indicators) {
        if (ind.type === 'ema') {
          const vals = calcEma(closes, ind.period);
          chart.addLineSeries({
            color: ind.color, lineWidth: 1,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
          }).setData(filterNull(vals, (v, i) => ({ time: times[i]!, value: v })));
        }

        if (ind.type === 'volume') {
          const volSeries = chart.addHistogramSeries({
            priceFormat: { type: 'volume' }, priceScaleId: 'volume',
          });
          volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
          volSeries.setData(
            candles.map((c, i) => ({
              time: times[i]!, value: c.volume,
              color: c.close >= c.open ? '#22c55e44' : '#ef444444',
            })),
          );
        }

        if (ind.type === 'bb') {
          const { upper, middle, lower } = calcBB(closes, ind.period, ind.stdDev);
          const base = { lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
          const mk   = (vals: (number | null)[]) => filterNull(vals, (v, i) => ({ time: times[i]!, value: v }));
          chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mk(upper));
          chart.addLineSeries({ ...base, color: '#ffffff22' }).setData(mk(middle));
          chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed }).setData(mk(lower));
        }
      }

      // ── Crosshair move → lift hovered candle to parent ────────────────────
      chart.subscribeCrosshairMove((param) => {
        if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
          crosshairCbRef.current?.(null);
          return;
        }
        const timeS  = param.time as number;
        const candle = candles.find((c) => Math.floor(c.openTime / 1000) === timeS) ?? null;
        crosshairCbRef.current?.(candle);
      });

      // ── RSI sub-pane ──────────────────────────────────────────────────────
      const rsiInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi',
      );

      if (rsiInd && rsiContainerRef.current) {
        rsiChartRef.current = createChart(rsiContainerRef.current, {
          layout: {
            background: { type: ColorType.Solid, color: '#0d0d14' },
            textColor: '#94a3b8', fontSize: 10,
          },
          grid: {
            vertLines: { color: '#1a1a2e', style: LineStyle.Solid },
            horzLines: { color: '#1a1a2e', style: LineStyle.Solid },
          },
          crosshair: { mode: CrosshairMode.Normal },
          timeScale: { timeVisible: true, secondsVisible: false, borderColor: '#1e293b', visible: false },
          rightPriceScale: { borderColor: '#1e293b', scaleMargins: { top: 0.1, bottom: 0.1 } },
          localization: { timeFormatter: makeTimeFormatter(timezone) },
          width:  rsiContainerRef.current.clientWidth,
          height: rsiContainerRef.current.clientHeight,
        });

        const rsiChart  = rsiChartRef.current;
        const rsiVals   = calcRsi(closes, rsiInd.period);
        const rsiSeries = rsiChart.addLineSeries({
          color: '#a78bfa', lineWidth: 1,
          priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true,
        });
        rsiSeries.setData(filterNull(rsiVals, (v, i) => ({ time: times[i]!, value: v })));
        rsiSeries.createPriceLine({ price: 70, color: '#ef444488', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        rsiSeries.createPriceLine({ price: 30, color: '#22c55e88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });

        // ── Sync main ↔ RSI time axes ────────────────────────────────────
        let syncing = false;
        chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range) return;
          syncing = true;
          rsiChart.timeScale().setVisibleLogicalRange(range);
          syncing = false;
        });
        rsiChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (syncing || !range) return;
          syncing = true;
          chart.timeScale().setVisibleLogicalRange(range);
          syncing = false;
        });
      }

      // ── Viewport restore / initial fit ────────────────────────────────────
      // Called AFTER RSI sync is wired up so RSI follows when range is restored.
      if (savedRangeRef.current) {
        // Indicator change on same dataset → restore user's previous viewport
        chart.timeScale().setVisibleLogicalRange(savedRangeRef.current);
        // RSI range propagates automatically via subscribeVisibleLogicalRangeChange
      } else {
        // New dataset (or very first load) → fit everything into view once
        chart.timeScale().fitContent();
        if (rsiChartRef.current) rsiChartRef.current.timeScale().fitContent();
      }

      // ── Responsive resize ─────────────────────────────────────────────────
      const wrapper = containerRef.current?.parentElement;
      if (wrapper) {
        const ro = new ResizeObserver(() => {
          if (containerRef.current) {
            chartRef.current?.applyOptions({
              width:  containerRef.current.clientWidth,
              height: containerRef.current.clientHeight,
            });
          }
          if (rsiContainerRef.current) {
            rsiChartRef.current?.applyOptions({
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
      // Save the current viewport before destroying the chart instance
      const range = chartRef.current?.timeScale().getVisibleLogicalRange();
      if (range) savedRangeRef.current = range;

      chartRef.current?.remove();
      chartRef.current = undefined;
      rsiChartRef.current?.remove();
      rsiChartRef.current = undefined;
      roCleanup?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, indicators]);

  // ── Timezone: apply without recreating chart ────────────────────────────────
  useEffect(() => {
    const localization      = { timeFormatter: makeTimeFormatter(timezone) };
    const tickMarkFormatter = makeTickMarkFormatter(timezone);
    chartRef.current?.applyOptions({ localization, timeScale: { tickMarkFormatter } });
    rsiChartRef.current?.applyOptions({ localization, timeScale: { tickMarkFormatter } });
  }, [timezone]);

  // ── Manual fit trigger (toolbar "fit to screen" button) ────────────────────
  useEffect(() => {
    if (fitTrigger > 0) {
      chartRef.current?.timeScale().fitContent();
      rsiChartRef.current?.timeScale().fitContent();
    }
  }, [fitTrigger]);

  return (
    <div className="w-full h-full flex flex-col">
      <div ref={containerRef} style={{ flex: rsiActive ? '1 1 75%' : '1 1 100%' }} />
      {rsiActive && (
        <div ref={rsiContainerRef} style={{ flex: '0 0 25%' }} className="border-t border-[#1a1a2e]" />
      )}
    </div>
  );
}
