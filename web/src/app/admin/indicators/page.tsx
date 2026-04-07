'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  createChart,
  IChartApi,
  ISeriesApi,
  CandlestickData,
  LineData,
  HistogramData,
  ColorType,
  CrosshairMode,
  Time,
} from 'lightweight-charts';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InputDef {
  key:      string;
  label:    string;
  type:     'int' | 'float' | 'source' | 'select';
  default:  number | string;
  min?:     number;
  max?:     number;
  options?: string[];
}

interface IndicatorDef {
  type:    string;
  label:   string;
  inputs:  InputDef[];
  outputs: string[];
}

interface CandleRow {
  open_time:  number;
  close_time: number;
  open:       string;
  high:       string;
  low:        string;
  close:      string;
  volume?:    string;
}

interface IndicatorPoint {
  openTime: number;
  value:    number | Record<string, number>;
}

const TIMEFRAMES = ['1h', '4h', '1d', '1w'];
const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? '';

// ─── Formatters ───────────────────────────────────────────────────────────────

function fmtPrice(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtPct(v: number): string { return v.toFixed(2); }
function fmtAtr(v: number): string { return v.toFixed(4); }
function fmtVol(v: number): string {
  return v.toLocaleString('en-US', { maximumFractionDigits: 3 });
}
function fmtDate(ms: number): string {
  const d      = new Date(ms);
  const day    = String(d.getUTCDate()).padStart(2, '0');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const mon    = months[d.getUTCMonth()];
  const yr     = String(d.getUTCFullYear()).slice(-2);
  const hr     = String(d.getUTCHours()).padStart(2, '0');
  const min    = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} '${yr}  ${hr}:${min}`;
}
function buildLabel(type: string, params: Record<string, string>): string {
  switch (type) {
    case 'ema':        return `EMA(${params['length'] ?? 9})`;
    case 'sma':        return `SMA(${params['length'] ?? 9})`;
    case 'rsi':        return `RSI(${params['length'] ?? 14})`;
    case 'macd':       return 'MACD';
    case 'bb':         return 'BB';
    case 'atr':        return `ATR(${params['length'] ?? 14})`;
    case 'stochastic': return 'Stoch';
    default:           return type.toUpperCase();
  }
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function toTime(ms: number): Time {
  return Math.floor(ms / 1000) as unknown as Time;
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function IndicatorsPage() {
  const [definitions, setDefinitions]         = useState<IndicatorDef[]>([]);
  const [selectedType, setSelectedType]       = useState('ema');
  const [paramValues, setParamValues]         = useState<Record<string, string>>({});
  const [symbol, setSymbol]                   = useState('BTCUSDT');
  const [timeframe, setTimeframe]             = useState('1h');
  const [limit, setLimit]                     = useState(200);
  const [loading, setLoading]                 = useState(false);
  const [error, setError]                     = useState<string | null>(null);

  // Data window state
  const [hoveredCandle, setHoveredCandle]         = useState<CandleRow | null>(null);
  const [hoveredIndicator, setHoveredIndicator]   = useState<IndicatorPoint | null>(null);
  const [activeType, setActiveType]               = useState('');
  const [activeParams, setActiveParams]           = useState<Record<string, string>>({});
  const [hasData, setHasData]                     = useState(false);

  // Refs for crosshair handler (avoids stale closures)
  const candlesRef  = useRef<CandleRow[]>([]);
  const indDataRef  = useRef<IndicatorPoint[]>([]);

  const mainRef    = useRef<HTMLDivElement>(null);
  const oscRef     = useRef<HTMLDivElement>(null);
  const mainChart  = useRef<IChartApi | null>(null);
  const oscChart   = useRef<IChartApi | null>(null);
  const seriesRefs = useRef<ISeriesApi<'Line' | 'Histogram'>[]>([]);

  // Load definitions once
  useEffect(() => {
    fetch(`${API}/api/backend/admin-api/indicator-definitions`)
      .then((r) => r.json())
      .then((data: IndicatorDef[]) => {
        setDefinitions(data);
        if (data.length > 0) {
          setSelectedType(data[0]!.type);
          const defaults: Record<string, string> = {};
          data[0]!.inputs.forEach((i) => { defaults[i.key] = String(i.default); });
          setParamValues(defaults);
        }
      })
      .catch(() => setError('Failed to load indicator definitions'));
  }, []);

  // When indicator type changes, reset param values to defaults
  useEffect(() => {
    const def = definitions.find((d) => d.type === selectedType);
    if (!def) return;
    const defaults: Record<string, string> = {};
    def.inputs.forEach((i) => { defaults[i.key] = String(i.default); });
    setParamValues(defaults);
  }, [selectedType, definitions]);

  const currentDef = definitions.find((d) => d.type === selectedType);

  // ─── Chart helpers ────────────────────────────────────────────────────────

  function chartTheme() {
    return {
      layout:     { background: { type: ColorType.Solid, color: '#0f1117' }, textColor: '#9ca3af' },
      grid:       { vertLines: { color: '#1f2937' }, horzLines: { color: '#1f2937' } },
      crosshair:  { mode: CrosshairMode.Normal },
      timeScale:  { borderColor: '#374151', timeVisible: true, secondsVisible: false },
      rightPriceScale: { borderColor: '#374151', minimumWidth: 80 },
      leftPriceScale:  { visible: false },
    };
  }

  function destroyCharts() {
    seriesRefs.current = [];
    if (mainChart.current) { mainChart.current.remove(); mainChart.current = null; }
    if (oscChart.current)  { oscChart.current.remove();  oscChart.current  = null; }
  }

  // ─── Calculate ────────────────────────────────────────────────────────────

  const calculate = useCallback(async () => {
    setError(null);
    setLoading(true);
    setHasData(false);
    destroyCharts();

    try {
      // Fetch candles
      const candleRes = await fetch(
        `${API}/api/backend/candles/crypto/binance/futures/${symbol.toUpperCase()}/${timeframe}?limit=${limit}`,
      );
      if (!candleRes.ok) throw new Error('Failed to fetch candles');
      const { data: candleRows }: { data: CandleRow[] } = await candleRes.json();
      const candles = [...candleRows].reverse();

      // Fetch indicator data
      const params = Object.fromEntries(
        Object.entries(paramValues).map(([k, v]) => [k, isNaN(Number(v)) ? v : Number(v)]),
      );
      const indRes = await fetch(
        `${API}/api/backend/admin-api/indicator?symbol=${symbol.toUpperCase()}` +
        `&timeframe=${timeframe}&indicator=${selectedType}` +
        `&params=${encodeURIComponent(JSON.stringify(params))}&limit=${limit}`,
      );
      if (!indRes.ok) throw new Error('Failed to calculate indicator');
      const indData: IndicatorPoint[] = await indRes.json();

      // Store in refs for crosshair handler
      candlesRef.current = candles;
      indDataRef.current = indData;

      // Seed data window with last point
      setHoveredCandle(candles[candles.length - 1] ?? null);
      setHoveredIndicator(indData[indData.length - 1] ?? null);
      setActiveType(selectedType);
      setActiveParams({ ...paramValues });
      setHasData(true);

      // Determine display mode
      const isOscillator = ['rsi', 'macd', 'stochastic', 'atr'].includes(selectedType);

      // Build main chart
      if (!mainRef.current) return;
      const mc = createChart(mainRef.current, {
        ...chartTheme(),
        width:  mainRef.current.clientWidth,
        height: mainRef.current.clientHeight,
        timeScale: { ...chartTheme().timeScale, visible: isOscillator ? false : true },
      });
      mainChart.current = mc;

      // Crosshair handler
      mc.subscribeCrosshairMove((param) => {
        const cs = candlesRef.current;
        const ds = indDataRef.current;
        if (!param.time) {
          setHoveredCandle(cs[cs.length - 1] ?? null);
          setHoveredIndicator(ds[ds.length - 1] ?? null);
          return;
        }
        const timeSec  = param.time as number;
        const candle   = cs.find((c) => Math.floor(Number(c.open_time) / 1000) === timeSec) ?? null;
        const indPoint = ds.find((d) => Math.floor(d.openTime / 1000) === timeSec) ?? null;
        setHoveredCandle(candle);
        setHoveredIndicator(indPoint);
      });

      // Candlestick series
      const cs = mc.addCandlestickSeries({
        upColor:   '#22c55e', downColor: '#ef4444',
        borderUpColor: '#22c55e', borderDownColor: '#ef4444',
        wickUpColor:   '#22c55e', wickDownColor:   '#ef4444',
      });
      cs.setData(candles.map((c) => ({
        time:  toTime(Number(c.open_time)),
        open:  parseFloat(c.open),
        high:  parseFloat(c.high),
        low:   parseFloat(c.low),
        close: parseFloat(c.close),
      } as CandlestickData)));

      if (!isOscillator) {
        // Overlay indicators on main chart
        if (selectedType === 'ema' || selectedType === 'sma') {
          const line = mc.addLineSeries({ color: '#818cf8', lineWidth: 2 });
          line.setData(indData.map((p) => ({
            time:  toTime(p.openTime),
            value: p.value as number,
          } as LineData)));
          seriesRefs.current.push(line);
        } else if (selectedType === 'bb') {
          const colors = ['#f59e0b', '#ffffff', '#f59e0b'];
          const styles: (0 | 1 | 2 | 3 | 4)[] = [1, 0, 1];
          ['upper', 'middle', 'lower'].forEach((key, i) => {
            const line = mc.addLineSeries({
              color: colors[i], lineWidth: 1,
              lineStyle: styles[i],
            });
            line.setData(indData.map((p) => ({
              time:  toTime(p.openTime),
              value: (p.value as Record<string, number>)[key]!,
            } as LineData)));
            seriesRefs.current.push(line);
          });
        }
      } else {
        // Oscillator pane
        if (!oscRef.current) return;
        const oc = createChart(oscRef.current, {
          ...chartTheme(),
          width:  oscRef.current.clientWidth,
          height: oscRef.current.clientHeight,
        });
        oscChart.current = oc;

        if (selectedType === 'rsi') {
          const line = oc.addLineSeries({ color: '#a78bfa', lineWidth: 2 });
          line.setData(indData.map((p) => ({ time: toTime(p.openTime), value: p.value as number } as LineData)));
          seriesRefs.current.push(line);
          line.createPriceLine({ price: 70, color: '#ef4444', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '70' });
          line.createPriceLine({ price: 30, color: '#22c55e', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '30' });

        } else if (selectedType === 'macd') {
          const macdLine = oc.addLineSeries({ color: '#818cf8', lineWidth: 2 });
          const sigLine  = oc.addLineSeries({ color: '#f59e0b', lineWidth: 1 });
          const hist     = oc.addHistogramSeries({ color: '#22c55e', priceScaleId: 'right' });
          macdLine.setData(indData.map((p) => ({ time: toTime(p.openTime), value: (p.value as Record<string, number>)['macd']! } as LineData)));
          sigLine.setData(indData.map((p) => ({ time: toTime(p.openTime), value: (p.value as Record<string, number>)['signal']! } as LineData)));
          hist.setData(indData.map((p) => {
            const h = (p.value as Record<string, number>)['histogram']!;
            return { time: toTime(p.openTime), value: h, color: h >= 0 ? '#22c55e80' : '#ef444480' } as HistogramData;
          }));
          seriesRefs.current.push(macdLine, sigLine);

        } else if (selectedType === 'stochastic') {
          const kLine = oc.addLineSeries({ color: '#818cf8', lineWidth: 2 });
          const dLine = oc.addLineSeries({ color: '#f59e0b', lineWidth: 1, lineStyle: 1 });
          kLine.setData(indData.map((p) => ({ time: toTime(p.openTime), value: (p.value as Record<string, number>)['k']! } as LineData)));
          dLine.setData(indData.map((p) => ({ time: toTime(p.openTime), value: (p.value as Record<string, number>)['d']! } as LineData)));
          kLine.createPriceLine({ price: 80, color: '#ef4444', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '80' });
          kLine.createPriceLine({ price: 20, color: '#22c55e', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '20' });
          seriesRefs.current.push(kLine, dLine);

        } else if (selectedType === 'atr') {
          const line = oc.addLineSeries({ color: '#34d399', lineWidth: 2 });
          line.setData(indData.map((p) => ({ time: toTime(p.openTime), value: p.value as number } as LineData)));
          seriesRefs.current.push(line);
        }

        // Sync time scales (bidirectional scroll/zoom)
        mc.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (range) oc.timeScale().setVisibleLogicalRange(range);
        });
        oc.timeScale().subscribeVisibleLogicalRangeChange((range) => {
          if (range) mc.timeScale().setVisibleLogicalRange(range);
        });

        // Sync crosshair between charts
        const oscFirstSeries = seriesRefs.current[0];
        if (oscFirstSeries) {
          mc.subscribeCrosshairMove((param) => {
            if (param.time) {
              oc.setCrosshairPosition(0, param.time, oscFirstSeries);
            } else {
              oc.clearCrosshairPosition();
            }
          });
          oc.subscribeCrosshairMove((param) => {
            if (param.time) {
              mc.setCrosshairPosition(0, param.time, cs);
            } else {
              mc.clearCrosshairPosition();
            }
          });
        }
      }

      mc.timeScale().fitContent();
      if (oscChart.current) oscChart.current.timeScale().fitContent();

      // Resize observer
      const ro = new ResizeObserver(() => {
        if (mainRef.current && mainChart.current) {
          mainChart.current.applyOptions({ width: mainRef.current.clientWidth, height: mainRef.current.clientHeight });
        }
        if (oscRef.current && oscChart.current) {
          oscChart.current.applyOptions({ width: oscRef.current.clientWidth, height: oscRef.current.clientHeight });
        }
      });
      if (mainRef.current) ro.observe(mainRef.current);
      if (oscRef.current)  ro.observe(oscRef.current);

    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe, selectedType, paramValues, limit]);

  const isOscillator = ['rsi', 'macd', 'stochastic', 'atr'].includes(selectedType);

  // ─── Data Window rows ─────────────────────────────────────────────────────

  function renderIndicatorRows() {
    if (!hoveredIndicator) return null;
    const label = buildLabel(activeType, activeParams);
    const v     = hoveredIndicator.value;

    if (typeof v === 'number') {
      const fmt = activeType === 'rsi' || activeType === 'stochastic'
        ? fmtPct(v)
        : activeType === 'atr'
          ? fmtAtr(v)
          : fmtPrice(v);
      return (
        <div className="flex justify-between gap-4">
          <span className="text-xs text-[var(--text-muted)]">{label}</span>
          <span className="text-xs font-mono text-[var(--text)] text-right">{fmt}</span>
        </div>
      );
    }

    const rec = v as Record<string, number>;
    if (activeType === 'bb') {
      return <>
        {(['upper','middle','lower'] as const).map((k) => (
          <div key={k} className="flex justify-between gap-4">
            <span className="text-xs text-[var(--text-muted)]">BB {k.charAt(0).toUpperCase() + k.slice(1)}</span>
            <span className="text-xs font-mono text-[var(--text)] text-right">{fmtPrice(rec[k] ?? 0)}</span>
          </div>
        ))}
      </>;
    }
    if (activeType === 'macd') {
      return <>
        {([['macd','MACD'],['signal','Signal'],['histogram','Histogram']] as [string,string][]).map(([k, lbl]) => (
          <div key={k} className="flex justify-between gap-4">
            <span className="text-xs text-[var(--text-muted)]">{lbl}</span>
            <span className="text-xs font-mono text-[var(--text)] text-right">{fmtPrice(rec[k] ?? 0)}</span>
          </div>
        ))}
      </>;
    }
    if (activeType === 'stochastic') {
      return <>
        {([['k','%K'],['d','%D']] as [string,string][]).map(([k, lbl]) => (
          <div key={k} className="flex justify-between gap-4">
            <span className="text-xs text-[var(--text-muted)]">{lbl}</span>
            <span className="text-xs font-mono text-[var(--text)] text-right">{fmtPct(rec[k] ?? 0)}</span>
          </div>
        ))}
      </>;
    }
    return null;
  }

  return (
    <div className="flex h-full gap-4 p-4">
      {/* Left panel */}
      <div className="w-64 shrink-0 flex flex-col gap-4 overflow-y-auto">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)] mb-3">Indicator Inspector</h2>
        </div>

        {/* Symbol + Timeframe */}
        <div className="space-y-2">
          <label className="text-xs text-[var(--text-muted)]">Symbol</label>
          <input
            className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)] uppercase"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          />
        </div>
        <div className="space-y-2">
          <label className="text-xs text-[var(--text-muted)]">Timeframe</label>
          <select
            className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)]"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
          >
            {TIMEFRAMES.map((tf) => <option key={tf}>{tf}</option>)}
          </select>
        </div>

        {/* Indicator type */}
        <div className="space-y-2">
          <label className="text-xs text-[var(--text-muted)]">Indicator</label>
          <select
            className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)]"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
          >
            {definitions.map((d) => <option key={d.type} value={d.type}>{d.label}</option>)}
          </select>
        </div>

        {/* Dynamic params */}
        {currentDef?.inputs.map((inp) => (
          <div key={inp.key} className="space-y-1">
            <label className="text-xs text-[var(--text-muted)]">{inp.label}</label>
            {inp.type === 'select' || inp.type === 'source' ? (
              <select
                className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)]"
                value={paramValues[inp.key] ?? String(inp.default)}
                onChange={(e) => setParamValues((p) => ({ ...p, [inp.key]: e.target.value }))}
              >
                {inp.options?.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input
                type="number"
                className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)]"
                value={paramValues[inp.key] ?? String(inp.default)}
                min={inp.min}
                max={inp.max}
                step={inp.type === 'float' ? 0.1 : 1}
                onChange={(e) => setParamValues((p) => ({ ...p, [inp.key]: e.target.value }))}
              />
            )}
          </div>
        ))}

        {/* Limit */}
        <div className="space-y-1">
          <label className="text-xs text-[var(--text-muted)]">Limit</label>
          <input
            type="number"
            className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded px-2 py-1.5 text-sm text-[var(--text)]"
            value={limit}
            min={50} max={2000}
            onChange={(e) => setLimit(parseInt(e.target.value, 10) || 200)}
          />
        </div>

        <button
          onClick={calculate}
          disabled={loading}
          className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium py-2 rounded transition-colors"
        >
          {loading ? 'Calculating…' : 'Calculate'}
        </button>

        {error && (
          <p className="text-xs text-red-400 bg-red-900/20 border border-red-800/30 rounded p-2">{error}</p>
        )}

        {/* Data Window */}
        {hasData && hoveredCandle && (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 mt-4">
            <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">
              Data Window
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-2">
              {fmtDate(Number(hoveredCandle.open_time))}
            </p>

            {/* OHLCV */}
            <div className="space-y-0.5">
              {([
                ['O', hoveredCandle.open],
                ['H', hoveredCandle.high],
                ['L', hoveredCandle.low],
                ['C', hoveredCandle.close],
              ] as [string, string][]).map(([lbl, val]) => (
                <div key={lbl} className="flex justify-between gap-4">
                  <span className="text-xs text-[var(--text-muted)]">{lbl}</span>
                  <span className="text-xs font-mono text-[var(--text)] text-right">{fmtPrice(parseFloat(val))}</span>
                </div>
              ))}
              {hoveredCandle.volume !== undefined && (
                <div className="flex justify-between gap-4">
                  <span className="text-xs text-[var(--text-muted)]">V</span>
                  <span className="text-xs font-mono text-[var(--text)] text-right">{fmtVol(parseFloat(hoveredCandle.volume))}</span>
                </div>
              )}
            </div>

            {/* Separator */}
            <div className="border-t border-[var(--border)] my-2" />

            {/* Indicator values */}
            <div className="space-y-0.5">
              {renderIndicatorRows()}
            </div>
          </div>
        )}
      </div>

      {/* Right panel — charts */}
      <div className="flex-1 flex flex-col gap-1 min-w-0">
        <div
          ref={mainRef}
          style={{ flex: '1 1 0' }}
          className="rounded border border-[var(--border)] overflow-hidden"
        />
        {isOscillator && (
          <div
            ref={oscRef}
            style={{
              flexShrink: 0,
              height: selectedType === 'macd' ? 200 : selectedType === 'stochastic' ? 160 : 180,
            }}
            className="rounded border border-[var(--border)] overflow-hidden"
          />
        )}
      </div>
    </div>
  );
}
