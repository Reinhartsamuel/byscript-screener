'use client';

import { useEffect, useRef, useState } from 'react';
import type { CandleBar } from '@/lib/api';
import type { ActiveIndicators, IndicatorConfig } from '@/lib/indicators';
import { calcEma, calcSma, calcWma, calcRsi, calcBB, calcMACD, calcStoch, calcATR } from '@/lib/indicators';

// Type alias for the saved viewport range (avoids importing the branded Logical type at module level)
type SavedRange = import('lightweight-charts').LogicalRange | null;

type CrosshairChangeData = {
  ohlcv: { open: number; high: number; low: number; close: number; volume: number };
  values: Record<string, number>;
} | null;

interface Props {
  candles:            CandleBar[];
  indicators:         ActiveIndicators;
  timezone?:          string;
  fitTrigger?:        number;
  onCrosshairChange?: (data: CrosshairChangeData) => void;
  /** Populated with live series refs keyed by indicator id; used by IndicatorDrawer */
  seriesMapRef?:      { current: Record<string, any> };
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
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour:     'numeric',
      minute:   'numeric',
      hour12:   false,
    }).formatToParts(d);
    const h = parseInt(parts.find((p) => p.type === 'hour')?.value   ?? '99', 10);
    const m = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '99', 10);
    if ((h === 0 || h === 24) && m === 0) {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        month:    'short',
        day:      'numeric',
      }).format(d);
    }
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour:     '2-digit',
      minute:   '2-digit',
      hour12:   false,
    }).format(d);
  };
}

export function CandleChart({
  candles,
  indicators,
  timezone          = 'UTC',
  fitTrigger        = 0,
  onCrosshairChange,
  seriesMapRef,
}: Props) {
  // ── Container and chart refs ────────────────────────────────────────────────
  const containerRef      = useRef<HTMLDivElement>(null);
  const rsiContainerRef   = useRef<HTMLDivElement>(null);
  const macdContainerRef  = useRef<HTMLDivElement>(null);
  const stochContainerRef = useRef<HTMLDivElement>(null);
  const atrContainerRef   = useRef<HTMLDivElement>(null);

  const chartRef      = useRef<IChartApi | undefined>(undefined);
  const rsiChartRef   = useRef<IChartApi | undefined>(undefined);
  const macdChartRef  = useRef<IChartApi | undefined>(undefined);
  const stochChartRef = useRef<IChartApi | undefined>(undefined);
  const atrChartRef   = useRef<IChartApi | undefined>(undefined);

  // Keep callback ref fresh — avoids stale closures inside the chart subscription
  const crosshairChangeCbRef = useRef(onCrosshairChange);
  crosshairChangeCbRef.current = onCrosshairChange;

  // Saved viewport range — restored after chart recreation
  const savedRangeRef    = useRef<SavedRange>(null);
  // Key of the last rendered candle dataset — detect symbol / timeframe switches
  const lastCandleKeyRef = useRef<number>(0);
  // Last valid OHLCV — shared between all crosshair callbacks
  const lastOhlcvRef = useRef<{
    open: number; high: number; low: number; close: number; volume: number;
  } | null>(null);

  // ── Active oscillator flags ─────────────────────────────────────────────────
  const rsiActive   = indicators.some((i) => i.type === 'rsi');
  const macdActive  = indicators.some((i) => i.type === 'macd');
  const stochActive = indicators.some((i) => i.type === 'stoch');
  const atrActive   = indicators.some((i) => i.type === 'atr');

  // ── Resizable pane heights ──────────────────────────────────────────────────
  const [paneHeights, setPaneHeights] = useState({
    rsi: 80, macd: 80, stoch: 80, atr: 80,
  });

  const startResize = (pane: keyof typeof paneHeights) => (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = paneHeights[pane];
    const onMove = (ev: MouseEvent) => {
      const delta = startY - ev.clientY; // drag up = larger pane
      const newH  = Math.max(80, Math.min(300, startH + delta));
      setPaneHeights((prev) => ({ ...prev, [pane]: newH }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
  };

  // ── Main effect: create / destroy chart on data or indicator change ──────────
  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    let mounted   = true;
    let roCleanup: (() => void) | undefined;

    void (async () => {
      const { createChart, ColorType, CrosshairMode, LineStyle } = await import('lightweight-charts');

      if (!mounted || !containerRef.current) return;

      // ── Clear stale series refs ─────────────────────────────────────────────
      if (seriesMapRef) seriesMapRef.current = {};

      // ── Detect dataset change (new symbol / timeframe) ──────────────────────
      const firstCandleTime = candles[0]?.openTime ?? 0;
      const isNewDataset    = firstCandleTime !== lastCandleKeyRef.current;
      if (isNewDataset) {
        lastCandleKeyRef.current = firstCandleTime;
        savedRangeRef.current    = null;
      }

      // ── Shared sub-chart factory ─────────────────────────────────────────────
      const createSubChart = (container: HTMLDivElement) => createChart(container, {
        layout: {
          background: { type: ColorType.Solid, color: '#0d0d14' },
          textColor: '#94a3b8', fontSize: 10,
        },
        grid: {
          vertLines: { color: '#1a1a2e', style: LineStyle.Solid },
          horzLines: { color: '#1a1a2e', style: LineStyle.Solid },
        },
        crosshair: { mode: CrosshairMode.Normal },
        timeScale: {
          timeVisible: true, secondsVisible: false,
          borderColor: '#1e293b', visible: false,
        },
        rightPriceScale: {
          borderColor: '#1e293b',
          scaleMargins: { top: 0.1, bottom: 0.1 },
        },
        localization: { timeFormatter: makeTimeFormatter(timezone) },
        width:  container.clientWidth,
        height: container.clientHeight,
      });

      // ── Binary-search helper: value of a series at a specific timestamp ──────
      function getSeriesValueAtTime(series: any, time: number): number | undefined {
        try {
          const data = series.data() as Array<{ time: number; value: number }>;
          if (!data?.length) return undefined;
          let lo = 0, hi = data.length - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (data[mid]!.time === time)  return data[mid]!.value;
            if (data[mid]!.time < time)    lo = mid + 1;
            else                           hi = mid - 1;
          }
          return undefined;
        } catch { return undefined; }
      }

      // ── Create main chart ────────────────────────────────────────────────────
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

      // ── Candlestick series ───────────────────────────────────────────────────
      const candleSeries = chart.addCandlestickSeries({
        upColor:         '#22c55e',
        downColor:       '#ef4444',
        borderUpColor:   '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor:     '#22c55e',
        wickDownColor:   '#ef4444',
      });

      const times  = candles.map((c) => Math.floor(c.openTime / 1000) as LWTime);
      const closes = candles.map((c) => c.close);
      const highs  = candles.map((c) => c.high);
      const lows   = candles.map((c) => c.low);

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

      // ── Helpers ──────────────────────────────────────────────────────────────
      const filterNull = <T,>(
        arr: (T | null)[],
        mapFn: (v: T, i: number) => { time: LWTime; value: T },
      ) => arr
        .map((v, i) => (v !== null ? mapFn(v, i) : null))
        .filter((d): d is { time: LWTime; value: T } => d !== null);

      const storeSeries = (id: string, series: unknown) => {
        if (seriesMapRef) seriesMapRef.current[id] = series;
      };

      // Store candleSeries for crosshair sync from sub-panes → main chart
      storeSeries('candleSeries', candleSeries);

      // ── Overlay indicators ───────────────────────────────────────────────────
      for (const ind of indicators) {
        const lw = (ind as { lineWidth?: number }).lineWidth ?? 1;

        if (ind.type === 'ema') {
          const vals = calcEma(closes, ind.period);
          const s = chart.addLineSeries({
            color: ind.color, lineWidth: lw as 1,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
          });
          s.setData(filterNull(vals, (v, i) => ({ time: times[i]!, value: v })));
          storeSeries(ind.id, s);
        }

        if (ind.type === 'sma') {
          const vals = calcSma(closes, ind.period);
          const s = chart.addLineSeries({
            color: ind.color, lineWidth: lw as 1,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
          });
          s.setData(filterNull(vals, (v, i) => ({ time: times[i]!, value: v })));
          storeSeries(ind.id, s);
        }

        if (ind.type === 'wma') {
          const vals = calcWma(closes, ind.period);
          const s = chart.addLineSeries({
            color: ind.color, lineWidth: lw as 1,
            priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
          });
          s.setData(filterNull(vals, (v, i) => ({ time: times[i]!, value: v })));
          storeSeries(ind.id, s);
        }

        if (ind.type === 'volume') {
          const volSeries = chart.addHistogramSeries({
            priceFormat: { type: 'volume' }, priceScaleId: 'volume',
          });
          volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
          volSeries.setData(
            candles.map((c, i) => ({
              time:  times[i]!,
              value: c.volume,
              color: c.close >= c.open ? '#22c55e44' : '#ef444444',
            })),
          );
          storeSeries(ind.id, volSeries);
        }

        if (ind.type === 'bb') {
          const { upper, middle, lower } = calcBB(closes, ind.period, ind.stdDev);
          const base = { lineWidth: lw as 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
          const mk   = (vals: (number | null)[]) => filterNull(vals, (v, i) => ({ time: times[i]!, value: v }));
          const upperSeries = chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed });
          upperSeries.setData(mk(upper));
          const midSeries = chart.addLineSeries({ ...base, color: '#ffffff22' });
          midSeries.setData(mk(middle));
          const lowerSeries = chart.addLineSeries({ ...base, color: '#f59e0b80', lineStyle: LineStyle.Dashed });
          lowerSeries.setData(mk(lower));
          storeSeries(ind.id,            midSeries);
          storeSeries(`${ind.id}-upper`, upperSeries);
          storeSeries(`${ind.id}-lower`, lowerSeries);
        }
      }

      // ── Find oscillator indicator configs (used for sub-panes + subscriptions) ─
      const rsiInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'rsi' }> => i.type === 'rsi',
      );
      const macdInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'macd' }> => i.type === 'macd',
      );
      const stochInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'stoch' }> => i.type === 'stoch',
      );
      const atrInd = indicators.find(
        (i): i is Extract<IndicatorConfig, { type: 'atr' }> => i.type === 'atr',
      );

      // ── RSI sub-pane ─────────────────────────────────────────────────────────
      if (rsiInd && rsiContainerRef.current) {
        rsiChartRef.current = createSubChart(rsiContainerRef.current);
        const rsiChart  = rsiChartRef.current;
        const rsiVals   = calcRsi(closes, rsiInd.period);
        const rsiLw     = rsiInd.lineWidth ?? 1;
        const rsiSeries = rsiChart.addLineSeries({
          color: '#a78bfa', lineWidth: rsiLw as 1,
          priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true,
        });
        rsiSeries.setData(filterNull(rsiVals, (v, i) => ({ time: times[i]!, value: v })));
        rsiSeries.createPriceLine({ price: 70, color: '#ef444488', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        rsiSeries.createPriceLine({ price: 30, color: '#22c55e88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        storeSeries(rsiInd.id, rsiSeries);
      }

      // ── MACD sub-pane ─────────────────────────────────────────────────────────
      if (macdInd && macdContainerRef.current) {
        macdChartRef.current = createSubChart(macdContainerRef.current);
        const macdChart = macdChartRef.current;
        const { macd, signal, histogram } = calcMACD(closes, macdInd.fast, macdInd.slow, macdInd.signal);
        const macdLw = macdInd.lineWidth ?? 1;

        // Histogram bars (colored by sign)
        const histSeries = macdChart.addHistogramSeries({
          priceLineVisible: false, lastValueVisible: false,
          color: '#3fb950',
        });
        histSeries.setData(
          candles
            .map((_, i) => histogram[i] !== null ? {
              time:  times[i]!,
              value: histogram[i]!,
              color: (histogram[i] ?? 0) >= 0 ? '#3fb95088' : '#f8514988',
            } : null)
            .filter((d): d is NonNullable<typeof d> => d !== null),
        );

        // MACD line
        const macdLineSeries = macdChart.addLineSeries({
          color: '#3b82f6', lineWidth: macdLw as 1,
          priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        });
        macdLineSeries.setData(filterNull(macd, (v, i) => ({ time: times[i]!, value: v })));

        // Signal line
        const signalSeries = macdChart.addLineSeries({
          color: '#f59e0b', lineWidth: 1,
          priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        });
        signalSeries.setData(filterNull(signal, (v, i) => ({ time: times[i]!, value: v })));

        storeSeries(macdInd.id,             macdLineSeries);
        storeSeries(`${macdInd.id}-signal`, signalSeries);
        storeSeries(`${macdInd.id}-hist`,   histSeries);
      }

      // ── Stochastic sub-pane ───────────────────────────────────────────────────
      if (stochInd && stochContainerRef.current) {
        stochChartRef.current = createSubChart(stochContainerRef.current);
        const stochChart = stochChartRef.current;
        const { k, d } = calcStoch(highs, lows, closes, stochInd.kPeriod, stochInd.dPeriod);
        const stochLw = stochInd.lineWidth ?? 1;

        // K line
        const kSeries = stochChart.addLineSeries({
          color: '#a78bfa', lineWidth: stochLw as 1,
          priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true,
        });
        kSeries.setData(filterNull(k, (v, i) => ({ time: times[i]!, value: v })));

        // D line
        const dSeries = stochChart.addLineSeries({
          color: '#f59e0b', lineWidth: 1,
          priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        });
        dSeries.setData(filterNull(d, (v, i) => ({ time: times[i]!, value: v })));

        // Level lines
        kSeries.createPriceLine({ price: 80, color: '#ef444488', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        kSeries.createPriceLine({ price: 20, color: '#22c55e88', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });

        storeSeries(stochInd.id,        kSeries);
        storeSeries(`${stochInd.id}-d`, dSeries);
      }

      // ── ATR sub-pane ──────────────────────────────────────────────────────────
      if (atrInd && atrContainerRef.current) {
        atrChartRef.current = createSubChart(atrContainerRef.current);
        const atrChart = atrChartRef.current;
        const atrVals  = calcATR(highs, lows, closes, atrInd.period);
        const atrLw    = atrInd.lineWidth ?? 1;

        const atrSeries = atrChart.addLineSeries({
          color: '#f59e0b', lineWidth: atrLw as 1,
          priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true,
        });
        atrSeries.setData(filterNull(atrVals, (v, i) => ({ time: times[i]!, value: v })));

        storeSeries(atrInd.id, atrSeries);
      }

      // ── Collect all active sub-charts ─────────────────────────────────────────
      const subCharts = [
        rsiChartRef.current,
        macdChartRef.current,
        stochChartRef.current,
        atrChartRef.current,
      ].filter(Boolean) as IChartApi[];

      // Sub-chart meta: chart ref + primary series id for crosshair position anchor
      const allSubChartMeta: Array<[IChartApi | undefined, string]> = [
        [rsiChartRef.current,   rsiInd?.id   ?? ''],
        [macdChartRef.current,  macdInd?.id  ?? ''],
        [stochChartRef.current, stochInd?.id ?? ''],
        [atrChartRef.current,   atrInd?.id   ?? ''],
      ];

      // ── Shared crosshair sync guard ───────────────────────────────────────────
      let crosshairSyncing = false;

      // ── Time axis sync — main ↔ all sub-charts ────────────────────────────────
      let timeRangeSyncing = false;

      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (timeRangeSyncing || !range) return;
        timeRangeSyncing = true;
        subCharts.forEach((sc) => sc.timeScale().setVisibleLogicalRange(range));
        timeRangeSyncing = false;
      });

      subCharts.forEach((sc) => {
        sc.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (timeRangeSyncing || !range) return;
          timeRangeSyncing = true;
          chart.timeScale().setVisibleLogicalRange(range);
          subCharts
            .filter((other) => other !== sc)
            .forEach((other) => other.timeScale().setVisibleLogicalRange(range));
          timeRangeSyncing = false;
        });
      });

      // ── Main chart crosshair ──────────────────────────────────────────────────
      chart.subscribeCrosshairMove((param) => {
        if (crosshairSyncing) return;
        if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
          crosshairChangeCbRef.current?.(null);
          crosshairSyncing = true;
          subCharts.forEach((sc) => { try { sc.clearCrosshairPosition(); } catch { /* ignore */ } });
          crosshairSyncing = false;
          return;
        }

        const timeS  = param.time as number;
        const candle = candles.find((c) => Math.floor(c.openTime / 1000) === timeS);
        if (!candle) return;

        const ohlcv = {
          open: candle.open, high: candle.high,
          low:  candle.low,  close: candle.close, volume: candle.volume,
        };
        lastOhlcvRef.current = ohlcv;

        // Build values: param.seriesData first (O(1) for main chart series),
        // then binary-search fallback for sub-chart series.
        const values: Record<string, number> = {};
        if (seriesMapRef) {
          for (const [key, series] of Object.entries(seriesMapRef.current)) {
            if (!series) continue;
            try {
              const fromParam = (param.seriesData as Map<unknown, { value?: number }>).get(series);
              if (fromParam !== undefined && typeof fromParam.value === 'number') {
                values[key] = fromParam.value;
                continue;
              }
              const fromTime = getSeriesValueAtTime(series, timeS);
              if (fromTime !== undefined) values[key] = fromTime;
            } catch { /* ignore */ }
          }
        }

        crosshairChangeCbRef.current?.({ ohlcv, values });

        // Sync crosshair position to all sub-charts
        crosshairSyncing = true;
        allSubChartMeta.forEach(([sc, seriesId]) => {
          if (!sc || !seriesId) return;
          const s = seriesMapRef?.current[seriesId];
          if (!s) return;
          const price = getSeriesValueAtTime(s, timeS);
          if (price !== undefined) try { sc.setCrosshairPosition(price, timeS as LWTime, s); } catch { /* ignore */ }
        });
        crosshairSyncing = false;
      });

      // ── Sub-chart crosshair subscriptions ─────────────────────────────────────
      allSubChartMeta.forEach(([sc]) => {
        if (!sc) return;
        sc.subscribeCrosshairMove((subParam) => {
          if (crosshairSyncing) return;
          if (!subParam.time || !subParam.point || subParam.point.x < 0 || subParam.point.y < 0) {
            crosshairChangeCbRef.current?.(null);
            crosshairSyncing = true;
            chartRef.current?.clearCrosshairPosition();
            subCharts.forEach((other) => {
              if (other !== sc) try { other.clearCrosshairPosition(); } catch { /* ignore */ }
            });
            crosshairSyncing = false;
            return;
          }

          const time   = subParam.time as number;
          const candle = candles.find((c) => Math.floor(c.openTime / 1000) === time);
          if (!candle) return;

          const ohlcv = {
            open: candle.open, high: candle.high,
            low:  candle.low,  close: candle.close, volume: candle.volume,
          };
          lastOhlcvRef.current = ohlcv;

          // Query all series by time via binary search
          const values: Record<string, number> = {};
          if (seriesMapRef) {
            for (const [key, series] of Object.entries(seriesMapRef.current)) {
              if (!series) continue;
              const v = getSeriesValueAtTime(series, time);
              if (v !== undefined) values[key] = v;
            }
          }

          crosshairChangeCbRef.current?.({ ohlcv, values });

          // Sync crosshair to main chart + all other sub-charts
          crosshairSyncing = true;
          const mainSeries = seriesMapRef?.current['candleSeries'];
          if (mainSeries) {
            try { chart.setCrosshairPosition(candle.close, time as LWTime, mainSeries); } catch { /* ignore */ }
          }
          allSubChartMeta.forEach(([other, otherId]) => {
            if (!other || other === sc || !otherId) return;
            const s = seriesMapRef?.current[otherId];
            if (!s) return;
            const price = getSeriesValueAtTime(s, time);
            if (price !== undefined) try { other.setCrosshairPosition(price, time as LWTime, s); } catch { /* ignore */ }
          });
          crosshairSyncing = false;
        });
      });

      // ── Viewport restore / initial fit ────────────────────────────────────────
      if (savedRangeRef.current) {
        chart.timeScale().setVisibleLogicalRange(savedRangeRef.current);
        // Sub-charts follow automatically via subscribeVisibleLogicalRangeChange
      } else {
        chart.timeScale().fitContent();
        subCharts.forEach((sc) => sc.timeScale().fitContent());
      }

      // ── Responsive resize ─────────────────────────────────────────────────────
      const ro = new ResizeObserver(() => {
        try {
          if (containerRef.current && chartRef.current) {
            chartRef.current.applyOptions({
              width:  containerRef.current.clientWidth,
              height: containerRef.current.clientHeight,
            });
          }
          if (rsiContainerRef.current && rsiChartRef.current) {
            rsiChartRef.current.applyOptions({
              width:  rsiContainerRef.current.clientWidth,
              height: rsiContainerRef.current.clientHeight,
            });
          }
          if (macdContainerRef.current && macdChartRef.current) {
            macdChartRef.current.applyOptions({
              width:  macdContainerRef.current.clientWidth,
              height: macdContainerRef.current.clientHeight,
            });
          }
          if (stochContainerRef.current && stochChartRef.current) {
            stochChartRef.current.applyOptions({
              width:  stochContainerRef.current.clientWidth,
              height: stochContainerRef.current.clientHeight,
            });
          }
          if (atrContainerRef.current && atrChartRef.current) {
            atrChartRef.current.applyOptions({
              width:  atrContainerRef.current.clientWidth,
              height: atrContainerRef.current.clientHeight,
            });
          }
        } catch {
          // ignore — chart may have been removed
        }
      });

      [containerRef, rsiContainerRef, macdContainerRef, stochContainerRef, atrContainerRef]
        .forEach((ref) => { if (ref.current) ro.observe(ref.current); });
      roCleanup = () => ro.disconnect();
    })();

    return () => {
      mounted = false;

      // 1. Capture chart instances and null refs FIRST so ResizeObserver
      //    callback finds undefined refs if it fires after disconnect
      const savedChart = chartRef.current;
      const savedRsi   = rsiChartRef.current;
      const savedMacd  = macdChartRef.current;
      const savedStoch = stochChartRef.current;
      const savedAtr   = atrChartRef.current;

      chartRef.current      = undefined;
      rsiChartRef.current   = undefined;
      macdChartRef.current  = undefined;
      stochChartRef.current = undefined;
      atrChartRef.current   = undefined;

      // 2. Disconnect ResizeObserver — refs are already null so any
      //    in-flight callback will skip applyOptions safely
      roCleanup?.();

      // 3. Save viewport range before destroying
      const range = savedChart?.timeScale().getVisibleLogicalRange();
      if (range) savedRangeRef.current = range;

      // 4. Clear container contents to prevent TradingView from mutating
      //    detached DOM nodes
      if (containerRef.current)      containerRef.current.innerHTML      = '';
      if (rsiContainerRef.current)   rsiContainerRef.current.innerHTML   = '';
      if (macdContainerRef.current)  macdContainerRef.current.innerHTML  = '';
      if (stochContainerRef.current) stochContainerRef.current.innerHTML = '';
      if (atrContainerRef.current)   atrContainerRef.current.innerHTML   = '';

      // 5. Remove chart instances
      try { savedChart?.remove(); } catch { /* ignore */ }
      try { savedRsi?.remove();   } catch { /* ignore */ }
      try { savedMacd?.remove();  } catch { /* ignore */ }
      try { savedStoch?.remove(); } catch { /* ignore */ }
      try { savedAtr?.remove();   } catch { /* ignore */ }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, indicators]);

  // ── Timezone: apply without recreating chart ────────────────────────────────
  useEffect(() => {
    const opts = {
      localization: { timeFormatter: makeTimeFormatter(timezone) },
      timeScale:    { tickMarkFormatter: makeTickMarkFormatter(timezone) },
    };
    [chartRef, rsiChartRef, macdChartRef, stochChartRef, atrChartRef]
      .forEach((r) => r.current?.applyOptions(opts));
  }, [timezone]);

  // ── Manual fit trigger (toolbar "fit to screen" button) ────────────────────
  useEffect(() => {
    if (fitTrigger > 0) {
      [chartRef, rsiChartRef, macdChartRef, stochChartRef, atrChartRef]
        .forEach((r) => r.current?.timeScale().fitContent());
    }
  }, [fitTrigger]);

  return (
    <div className="w-full h-full flex flex-col">

      {/* Main chart — gets all remaining height */}
      <div ref={containerRef} style={{ flex: 1, minHeight: 200 }} />

      {/* RSI pane */}
      {rsiActive && (
        <>
          <div
            onMouseDown={startResize('rsi')}
            style={{ height: '4px', cursor: 'row-resize', background: '#1a1a2e', flexShrink: 0 }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#00e5c3')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#1a1a2e')}
          />
          <div
            ref={rsiContainerRef}
            style={{ height: paneHeights.rsi, flexShrink: 0 }}
            className="border-t border-[#1a1a2e]"
          />
        </>
      )}

      {/* MACD pane */}
      {macdActive && (
        <>
          <div
            onMouseDown={startResize('macd')}
            style={{ height: '4px', cursor: 'row-resize', background: '#1a1a2e', flexShrink: 0 }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#00e5c3')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#1a1a2e')}
          />
          <div
            ref={macdContainerRef}
            style={{ height: paneHeights.macd, flexShrink: 0 }}
            className="border-t border-[#1a1a2e]"
          />
        </>
      )}

      {/* Stochastic pane */}
      {stochActive && (
        <>
          <div
            onMouseDown={startResize('stoch')}
            style={{ height: '4px', cursor: 'row-resize', background: '#1a1a2e', flexShrink: 0 }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#00e5c3')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#1a1a2e')}
          />
          <div
            ref={stochContainerRef}
            style={{ height: paneHeights.stoch, flexShrink: 0 }}
            className="border-t border-[#1a1a2e]"
          />
        </>
      )}

      {/* ATR pane */}
      {atrActive && (
        <>
          <div
            onMouseDown={startResize('atr')}
            style={{ height: '4px', cursor: 'row-resize', background: '#1a1a2e', flexShrink: 0 }}
            onMouseEnter={(e) => (e.currentTarget.style.background = '#00e5c3')}
            onMouseLeave={(e) => (e.currentTarget.style.background = '#1a1a2e')}
          />
          <div
            ref={atrContainerRef}
            style={{ height: paneHeights.atr, flexShrink: 0 }}
            className="border-t border-[#1a1a2e]"
          />
        </>
      )}

    </div>
  );
}
