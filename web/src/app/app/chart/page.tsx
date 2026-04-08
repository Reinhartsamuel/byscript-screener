'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { getCandles, getInventory, type CandleBar, type InventoryAsset } from '@/lib/api';
import { useIndicators } from '@/contexts/IndicatorContext';
import { IndicatorDrawer } from '@/components/IndicatorDrawer';
import type { IndicatorConfig } from '@/lib/indicators';
import { EMA_COLORS, calcEma, calcSma, calcWma, calcRsi, calcBB, calcATR, calcMACD, calcStoch, calcOBV } from '@/lib/indicators';

// Lazy-load chart — browser-only (no SSR)
const CandleChart = dynamic(
  () => import('@/components/CandleChart').then((m) => m.CandleChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

// ─── Config ───────────────────────────────────────────────────────────────────

const TIMEZONES = [
  { label: 'UTC',                            value: 'UTC' },
  { label: '(UTC-10) Honolulu',              value: 'Pacific/Honolulu' },
  { label: '(UTC-8) Anchorage',              value: 'America/Anchorage' },
  { label: '(UTC-7) Los Angeles',            value: 'America/Los_Angeles' },
  { label: '(UTC-7) Phoenix',                value: 'America/Phoenix' },
  { label: '(UTC-7) Vancouver',              value: 'America/Vancouver' },
  { label: '(UTC-6) Denver',                 value: 'America/Denver' },
  { label: '(UTC-6) Mexico City',            value: 'America/Mexico_City' },
  { label: '(UTC-5) Bogota',                 value: 'America/Bogota' },
  { label: '(UTC-5) Chicago',                value: 'America/Chicago' },
  { label: '(UTC-5) Lima',                   value: 'America/Lima' },
  { label: '(UTC-4) Caracas',                value: 'America/Caracas' },
  { label: '(UTC-4) New York',               value: 'America/New_York' },
  { label: '(UTC-4) Toronto',                value: 'America/Toronto' },
  { label: '(UTC-3) Buenos Aires',           value: 'America/Argentina/Buenos_Aires' },
  { label: '(UTC-3) Halifax',                value: 'America/Halifax' },
  { label: '(UTC-3) Santiago',               value: 'America/Santiago' },
  { label: '(UTC-3) Sao Paulo',              value: 'America/Sao_Paulo' },
  { label: '(UTC) Azores',                   value: 'Atlantic/Azores' },
  { label: '(UTC) Reykjavik',                value: 'Atlantic/Reykjavik' },
  { label: '(UTC+1) Casablanca',             value: 'Africa/Casablanca' },
  { label: '(UTC+1) Dublin',                 value: 'Europe/Dublin' },
  { label: '(UTC+1) Lagos',                  value: 'Africa/Lagos' },
  { label: '(UTC+1) Lisbon',                 value: 'Europe/Lisbon' },
  { label: '(UTC+1) London',                 value: 'Europe/London' },
  { label: '(UTC+1) Tunis',                  value: 'Africa/Tunis' },
  { label: '(UTC+2) Amsterdam',              value: 'Europe/Amsterdam' },
  { label: '(UTC+2) Athens',                 value: 'Europe/Athens' },
  { label: '(UTC+2) Berlin',                 value: 'Europe/Berlin' },
  { label: '(UTC+2) Cairo',                  value: 'Africa/Cairo' },
  { label: '(UTC+2) Helsinki',               value: 'Europe/Helsinki' },
  { label: '(UTC+2) Jerusalem',              value: 'Asia/Jerusalem' },
  { label: '(UTC+2) Johannesburg',           value: 'Africa/Johannesburg' },
  { label: '(UTC+2) Paris',                  value: 'Europe/Paris' },
  { label: '(UTC+2) Rome',                   value: 'Europe/Rome' },
  { label: '(UTC+2) Stockholm',              value: 'Europe/Stockholm' },
  { label: '(UTC+3) Baghdad',                value: 'Asia/Baghdad' },
  { label: '(UTC+3) Istanbul',               value: 'Europe/Istanbul' },
  { label: '(UTC+3) Kuwait',                 value: 'Asia/Kuwait' },
  { label: '(UTC+3) Moscow',                 value: 'Europe/Moscow' },
  { label: '(UTC+3) Nairobi',                value: 'Africa/Nairobi' },
  { label: '(UTC+3) Riyadh',                 value: 'Asia/Riyadh' },
  { label: '(UTC+4) Abu Dhabi',              value: 'Asia/Dubai' },
  { label: '(UTC+4) Baku',                   value: 'Asia/Baku' },
  { label: '(UTC+4) Dubai',                  value: 'Asia/Dubai' },
  { label: '(UTC+4) Muscat',                 value: 'Asia/Muscat' },
  { label: '(UTC+4:30) Kabul',               value: 'Asia/Kabul' },
  { label: '(UTC+5) Islamabad',              value: 'Asia/Karachi' },
  { label: '(UTC+5) Karachi',                value: 'Asia/Karachi' },
  { label: '(UTC+5:30) Chennai',             value: 'Asia/Kolkata' },
  { label: '(UTC+5:30) Mumbai',              value: 'Asia/Kolkata' },
  { label: '(UTC+5:30) New Delhi',           value: 'Asia/Kolkata' },
  { label: '(UTC+5:45) Kathmandu',           value: 'Asia/Kathmandu' },
  { label: '(UTC+6) Almaty',                 value: 'Asia/Almaty' },
  { label: '(UTC+6) Dhaka',                  value: 'Asia/Dhaka' },
  { label: '(UTC+6:30) Yangon',              value: 'Asia/Yangon' },
  { label: '(UTC+7) Bangkok',                value: 'Asia/Bangkok' },
  { label: '(UTC+7) Hanoi',                  value: 'Asia/Bangkok' },
  { label: '(UTC+7) Jakarta',                value: 'Asia/Jakarta' },
  { label: '(UTC+8) Beijing',                value: 'Asia/Shanghai' },
  { label: '(UTC+8) Chongqing',              value: 'Asia/Shanghai' },
  { label: '(UTC+8) Hong Kong',              value: 'Asia/Hong_Kong' },
  { label: '(UTC+8) Kuala Lumpur',           value: 'Asia/Kuala_Lumpur' },
  { label: '(UTC+8) Perth',                  value: 'Australia/Perth' },
  { label: '(UTC+8) Singapore',              value: 'Asia/Singapore' },
  { label: '(UTC+8) Taipei',                 value: 'Asia/Taipei' },
  { label: '(UTC+8) Ulaanbaatar',            value: 'Asia/Ulaanbaatar' },
  { label: '(UTC+9) Osaka',                  value: 'Asia/Tokyo' },
  { label: '(UTC+9) Seoul',                  value: 'Asia/Seoul' },
  { label: '(UTC+9) Tokyo',                  value: 'Asia/Tokyo' },
  { label: '(UTC+9:30) Adelaide',            value: 'Australia/Adelaide' },
  { label: '(UTC+9:30) Darwin',              value: 'Australia/Darwin' },
  { label: '(UTC+10) Brisbane',              value: 'Australia/Brisbane' },
  { label: '(UTC+10) Canberra',              value: 'Australia/Sydney' },
  { label: '(UTC+10) Melbourne',             value: 'Australia/Melbourne' },
  { label: '(UTC+10) Sydney',                value: 'Australia/Sydney' },
  { label: '(UTC+12) Auckland',              value: 'Pacific/Auckland' },
  { label: '(UTC+12) Fiji',                  value: 'Pacific/Fiji' },
];

// ─── Asset color / label / name helpers ──────────────────────────────────────

const KNOWN_COLORS: Record<string, string> = {
  // Crypto
  BTCUSDT: '#f7931a', ETHUSDT: '#627eea', SOLUSDT: '#9945ff',
  BNBUSDT: '#f3ba2f', XRPUSDT: '#346aa9', ADAUSDT: '#0033ad',
  DOGEUSDT: '#c2a633', AVAXUSDT: '#e84142', DOTUSDT: '#e6007a',
  LINKUSDT: '#2a5ada', MATICUSDT: '#8247e5', LTCUSDT: '#b8b8b8',
  UNIUSDT: '#ff007a', ATOMUSDT: '#2e3148', ETCUSDT: '#328332',
  XLMUSDT: '#000000', TRXUSDT: '#e8112d', NEARUSDT: '#00c08b',
  ALGOUSDT: '#000000', VETUSDT: '#15bdff', FILUSDT: '#0090ff',
  AAVEUSDT: '#b6509e', SNXUSDT: '#00d1ff', COMPUSDT: '#00d395',
  MKRUSDT: '#1aab9b', SUSHIUSDT: '#fa52a0', YFIUSDT: '#006ae3',
  // Commodities
  XAUUSD: '#f5c542', XAGUSD: '#c0c0c0', XPTUSD: '#e5e4e2', XPDUSD: '#c4a000',
  CLUSD: '#3e5c8c', GCUSD: '#f5c542',
  // Forex
  EURUSD: '#003399', GBPUSD: '#cf142b', USDJPY: '#bc002d',
  AUDUSD: '#00843d', USDCAD: '#ff0000', USDCHF: '#ff0000',
  NZDUSD: '#00843d', EURGBP: '#003399', EURJPY: '#003399',
};

const HASH_PALETTE = [
  '#e05c5c', '#e07c5c', '#e0a05c', '#e0c85c',
  '#a8e05c', '#5ce07c', '#5ce0b8', '#5cb8e0',
  '#5c7ce0', '#8c5ce0', '#c05ce0', '#e05cb0',
  '#5ce0e0', '#c8a05c', '#5ca0c8', '#a05ce0',
];

function getAssetColor(symbol: string): string {
  if (KNOWN_COLORS[symbol]) return KNOWN_COLORS[symbol]!;
  let hash = 5381;
  for (let i = 0; i < symbol.length; i++) {
    hash = ((hash << 5) + hash) ^ symbol.charCodeAt(i);
    hash = hash >>> 0;
  }
  return HASH_PALETTE[hash % HASH_PALETTE.length]!;
}

function getAssetLabel(symbol: string): string {
  if (/^[A-Z]{6}$/.test(symbol)) return `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
  const quoteTokens = ['USDT', 'BUSD', 'BTC', 'ETH', 'BNB', 'USD'];
  for (const quote of quoteTokens) {
    if (symbol.endsWith(quote) && symbol.length > quote.length)
      return `${symbol.slice(0, symbol.length - quote.length)}/${quote}`;
  }
  return symbol;
}

const KNOWN_NAMES: Record<string, string> = {
  BTCUSDT: 'Bitcoin',   ETHUSDT: 'Ethereum',  SOLUSDT: 'Solana',
  BNBUSDT: 'BNB',       XRPUSDT: 'Ripple',    ADAUSDT: 'Cardano',
  DOGEUSDT: 'Dogecoin', AVAXUSDT: 'Avalanche', DOTUSDT: 'Polkadot',
  LINKUSDT: 'Chainlink', MATICUSDT: 'Polygon', LTCUSDT: 'Litecoin',
  UNIUSDT: 'Uniswap',   ATOMUSDT: 'Cosmos',   XAUUSD: 'Gold',
  XAGUSD: 'Silver',     EURUSD: 'Euro',        GBPUSD: 'Pound',
  USDJPY: 'Yen',        AUDUSD: 'Aussie',
};

function getAssetName(symbol: string): string {
  return KNOWN_NAMES[symbol] ?? symbol;
}

const TIMEFRAMES = ['1h', '4h', '1d', '1w'];

const CANDLE_LIMIT = 5000;

// ─── Indicator helpers ────────────────────────────────────────────────────────

function formatLabel(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'ema':    return `EMA ${ind.period}`;
    case 'sma':    return `SMA ${ind.period}`;
    case 'wma':    return `WMA ${ind.period}`;
    case 'bb':     return `BB (${ind.period},${ind.stdDev})`;
    case 'rsi':    return `RSI (${ind.period})`;
    case 'macd':   return `MACD (${ind.fast},${ind.slow},${ind.signal})`;
    case 'stoch':  return `Stoch (${ind.kPeriod},${ind.dPeriod})`;
    case 'atr':    return `ATR (${ind.period})`;
    case 'obv':    return 'OBV';
    case 'volume': return 'Vol';
  }
}

function formatColor(ind: IndicatorConfig): string {
  switch (ind.type) {
    case 'ema':    return ind.color;
    case 'sma':    return ind.color;
    case 'wma':    return ind.color;
    case 'bb':     return '#f59e0b';
    case 'rsi':    return '#a78bfa';
    case 'macd':   return '#38bdf8';
    case 'stoch':  return '#34d399';
    case 'atr':    return '#fb923c';
    case 'obv':    return '#22d3ee';
    case 'volume': return '#64748b';
  }
}

/** Create a default IndicatorConfig for a given type. */
function makeIndicator(type: IndicatorConfig['type'], existing: IndicatorConfig[]): IndicatorConfig {
  const uid      = `${type}-${Date.now()}`;
  const colorIdx = (t: string) =>
    EMA_COLORS[existing.filter((i) => i.type === t).length % EMA_COLORS.length]!;

  switch (type) {
    case 'ema':    return { type: 'ema',    id: uid, period: 9,  color: colorIdx('ema') };
    case 'sma':    return { type: 'sma',    id: uid, period: 20, color: colorIdx('sma') };
    case 'wma':    return { type: 'wma',    id: uid, period: 20, color: colorIdx('wma') };
    case 'bb':     return { type: 'bb',     id: uid, period: 20, stdDev: 2 };
    case 'rsi':    return { type: 'rsi',    id: uid, period: 14 };
    case 'macd':   return { type: 'macd',   id: uid, fast: 12, slow: 26, signal: 9 };
    case 'stoch':  return { type: 'stoch',  id: uid, kPeriod: 14, dPeriod: 3 };
    case 'atr':    return { type: 'atr',    id: uid, period: 14 };
    case 'obv':    return { type: 'obv',    id: uid };
    case 'volume': return { type: 'volume', id: uid };
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(v: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtVol(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000)     return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)         return `${(v / 1_000).toFixed(2)}K`;
  return v.toFixed(2);
}

function fmtTimezone(label: string): string {
  const m = label.match(/^\(UTC([^)]*)\)\s*(.+)$/);
  return m ? `UTC${m[1]} · ${m[2]}` : label;
}

// ─── IndicatorChip ────────────────────────────────────────────────────────────

function IndicatorChip({
  label, color, value, valueId, active, onClick, onRemove,
}: {
  label:    string;
  color:    string;
  value?:   string;
  valueId?: string;
  active?:  boolean;
  onClick?: () => void;
  onRemove: () => void;
}) {
  const [hovered,  setHovered]  = useState(false);
  const [xHovered, setXHovered] = useState(false);

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setXHovered(false); }}
      style={{
        display: 'flex', alignItems: 'center', gap: '5px',
        background: active ? '#0d2420' : '#161b22',
        border: `1px solid ${active ? '#00e5c3' : hovered ? '#30363d' : '#21262d'}`,
        borderRadius: '5px', padding: '3px 8px', height: '24px',
        fontFamily: 'monospace', fontSize: '11px',
        color: hovered ? '#e6edf3' : '#7d8590',
        cursor: onClick ? 'pointer' : 'default', flexShrink: 0,
        transition: 'border-color 0.12s, color 0.12s, background 0.12s',
      }}
    >
      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: color, flexShrink: 0 }} />
      {label}
      <span id={valueId} style={{ color: active ? '#00e5c3aa' : '#484f58', marginLeft: '1px' }}>
        {value ? `· ${value}` : ''}
      </span>
      {hovered && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          onMouseEnter={() => setXHovered(true)}
          onMouseLeave={() => setXHovered(false)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: '10px', color: xHovered ? '#f85149' : '#3d444d',
            padding: '0 0 0 2px', lineHeight: 1, transition: 'color 0.12s',
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChartPage() {
  const [symbol,     setSymbol]     = useState('BTCUSDT');
  const [timeframe,  setTimeframe]  = useState('1h');
  const [candles,    setCandles]    = useState<CandleBar[]>([]);
  const [assets,     setAssets]     = useState<InventoryAsset[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [timezone,   setTimezone]   = useState<string>(() => {
    if (typeof window === 'undefined') return 'UTC';
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return TIMEZONES.find((tz) => tz.value === browserTz)?.value ?? 'UTC';
  });
  const [fitTrigger,    setFitTrigger]    = useState(0);
  const [tzOpen,        setTzOpen]        = useState(false);

  // Drawer state
  const [drawerOpen,        setDrawerOpen]        = useState(false);
  const [drawerMode,        setDrawerMode]        = useState<'picker' | 'edit'>('picker');
  const [activeIndicatorId, setActiveIndicatorId] = useState<string | null>(null);

  const pickerWrapperRef = useRef<HTMLDivElement>(null);
  const tzWrapperRef     = useRef<HTMLDivElement>(null);
  const seriesMapRef     = useRef<Record<string, any>>({});
  const assetsRef        = useRef<InventoryAsset[]>([]);
  const abortRef         = useRef<AbortController | null>(null);

  const { indicators, setIndicators, visibility, toggleVisibility } = useIndicators();

  const visibleIndicators = indicators.filter((i) => visibility[i.id] !== false);

  const lastCandle = candles[candles.length - 1] ?? null;

  // ── Live indicator values for chips ─────────────────────────────────────────
  const indicatorValues = useMemo<Record<string, string>>(() => {
    if (!candles.length) return {};
    const closes  = candles.map((c) => c.close);
    const highs   = candles.map((c) => c.high);
    const lows    = candles.map((c) => c.low);
    const volumes = candles.map((c) => c.volume);
    const result: Record<string, string> = {};

    const lastFmt = (arr: (number | null)[], decimals = 2): string => {
      const v = arr[arr.length - 1];
      return v != null ? v.toFixed(decimals) : '';
    };

    for (const ind of indicators) {
      switch (ind.type) {
        case 'ema':    result[ind.id] = lastFmt(calcEma(closes, ind.period));  break;
        case 'sma':    result[ind.id] = lastFmt(calcSma(closes, ind.period));  break;
        case 'wma':    result[ind.id] = lastFmt(calcWma(closes, ind.period));  break;
        case 'rsi':    result[ind.id] = lastFmt(calcRsi(closes, ind.period), 1); break;
        case 'bb': {
          const { upper, middle, lower } = calcBB(closes, ind.period, ind.stdDev);
          result[ind.id]                  = lastFmt(middle);
          result[`${ind.id}-upper`]       = lastFmt(upper);
          result[`${ind.id}-lower`]       = lastFmt(lower);
          break;
        }
        case 'macd': {
          const { macd, signal, histogram } = calcMACD(closes, ind.fast, ind.slow, ind.signal);
          result[ind.id]               = lastFmt(macd, 4);
          result[`${ind.id}-signal`]   = lastFmt(signal, 4);
          result[`${ind.id}-hist`]     = lastFmt(histogram, 4);
          break;
        }
        case 'stoch': {
          const { k, d } = calcStoch(highs, lows, closes, ind.kPeriod, ind.dPeriod);
          result[ind.id]        = lastFmt(k, 1);
          result[`${ind.id}-d`] = lastFmt(d, 1);
          break;
        }
        case 'atr': {
          const atr = calcATR(highs, lows, closes, ind.period);
          result[ind.id] = lastFmt(atr);
          break;
        }
        case 'obv': {
          const obv = calcOBV(closes, volumes);
          const last = obv[obv.length - 1] ?? 0;
          result[ind.id] = (last < 0 ? '-' : '') + fmtVol(Math.abs(last));
          break;
        }
        case 'volume': {
          result[ind.id] = fmtVol(volumes[volumes.length - 1] ?? 0);
          break;
        }
      }
    }
    return result;
  }, [candles, indicators]);

  // Close asset picker on outside click / Escape
  useEffect(() => {
    if (!pickerOpen) return;
    function onMouse(e: MouseEvent) {
      if (!pickerWrapperRef.current?.contains(e.target as Node)) setPickerOpen(false);
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setPickerOpen(false); }
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown',   onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown',   onKey);
    };
  }, [pickerOpen]);

  // Close timezone dropdown on outside click / Escape
  useEffect(() => {
    if (!tzOpen) return;
    function onMouse(e: MouseEvent) {
      if (!tzWrapperRef.current?.contains(e.target as Node)) setTzOpen(false);
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setTzOpen(false); }
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown',   onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown',   onKey);
    };
  }, [tzOpen]);

  // Load inventory on mount
  useEffect(() => {
    void getInventory().then((inv) => {
      const seen   = new Set<string>();
      const unique = inv.filter((a) => {
        if (seen.has(a.symbol)) return false;
        seen.add(a.symbol);
        return true;
      });
      assetsRef.current = unique; // update ref immediately (no re-render, no load re-trigger)
      setAssets(unique);          // update state for UI only
    });
  }, []);

  // Switch to first available asset if current symbol isn't in inventory
  useEffect(() => {
    if (assets.length > 0 && !assets.find((a) => a.symbol === symbol)) {
      setSymbol(assets[0]!.symbol);
    }
  }, [assets]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    // Cancel any in-flight load
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const { signal } = abortRef.current;

    setLoading(true);
    setError(null);
    setCandles([]); // force CandleChart unmount while loading new asset

    try {
      const asset = assetsRef.current.find((a) => a.symbol === symbol);
      const bars = await getCandles(
        symbol, timeframe, CANDLE_LIMIT,
        asset?.provider ?? 'binance',
        asset?.category ?? 'crypto',
        asset?.market   ?? 'futures',
      );

      if (signal.aborted) return; // superseded by a newer load

      setCandles(bars);
    } catch (e) {
      if (signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Failed to load candles');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [symbol, timeframe]); // assets removed — use assetsRef to avoid re-triggering load on inventory fetch

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 200);
    return () => clearTimeout(t);
  }, [load]);

  // ── Drawer handlers ──────────────────────────────────────────────────────────

  const handleChipClick = (id: string) => {
    if (activeIndicatorId === id && drawerOpen) {
      setDrawerOpen(false);
      setActiveIndicatorId(null);
    } else {
      setActiveIndicatorId(id);
      setDrawerMode('edit');
      setDrawerOpen(true);
    }
  };

  const handleAddClick = () => {
    setActiveIndicatorId(null);
    setDrawerMode('picker');
    setDrawerOpen(true);
  };

  const handleDrawerAdd = (type: IndicatorConfig['type']) => {
    const newInd = makeIndicator(type, indicators);
    setIndicators([...indicators, newInd]);
    setActiveIndicatorId(newInd.id);
    setDrawerMode('edit');
    // drawer stays open — switches to edit mode
  };

  const handleDrawerUpdate = (updated: IndicatorConfig) => {
    setIndicators(indicators.map((i) => (i.id === updated.id ? updated : i)));
  };

  const handleDrawerClose = () => {
    setDrawerOpen(false);
    setActiveIndicatorId(null);
  };

  // ── Crosshair DOM updates (direct mutation for performance) ─────────────────

  type CrosshairData = {
    ohlcv: { open: number; high: number; low: number; close: number; volume: number };
    values: Record<string, number>;
  } | null;

  const crosshairChangeCbRef = useRef<((data: CrosshairData) => void) | undefined>(undefined);

  const handleCrosshairChange = useCallback((data: CrosshairData) => {
    // OHLCV source: hovered bar or last candle on revert
    const ohlcv = data?.ohlcv ?? (candles.length > 0
      ? (() => { const c = candles[candles.length - 1]!; return { open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }; })()
      : null);
    if (!ohlcv) return;

    const isUp     = ohlcv.close >= ohlcv.open;
    const valColor = isUp ? '#3fb950' : '#f85149';

    const setEl = (id: string, text: string, color?: string, bg?: string, border?: string) => {
      const el = document.getElementById(id) as HTMLElement | null;
      if (!el) return;
      el.textContent = text;
      if (color  !== undefined) el.style.color           = color;
      if (bg     !== undefined) el.style.backgroundColor = bg;
      if (border !== undefined) el.style.borderColor     = border;
    };

    setEl('chart-ohlcv-o', fmt(ohlcv.open),        valColor);
    setEl('chart-ohlcv-h', fmt(ohlcv.high),        valColor);
    setEl('chart-ohlcv-l', fmt(ohlcv.low),         valColor);
    setEl('chart-ohlcv-c', fmt(ohlcv.close),       valColor);
    setEl('chart-ohlcv-v', fmtVol(ohlcv.volume),   '#7d8590');

    const change    = ohlcv.close - ohlcv.open;
    const changePct = ohlcv.open !== 0 ? (change / ohlcv.open) * 100 : 0;
    const sign      = change >= 0 ? '+' : '';
    setEl(
      'chart-ohlcv-badge',
      `${sign}${fmt(change)} (${sign}${changePct.toFixed(2)}%)`,
      valColor, isUp ? '#1a2e1a' : '#2e1a1a', valColor,
    );

    // Helper: get value from param.values map, or read series last point on revert
    const isRevert = data === null;
    const vals     = data?.values ?? {};

    const getVal = (key: string): number | undefined => {
      if (!isRevert) return vals[key];
      const series = seriesMapRef.current[key];
      if (!series) return undefined;
      try {
        const d = (series.data() as Array<{ value: number }>);
        const last = d[d.length - 1];
        return (last && typeof last.value === 'number') ? last.value : undefined;
      } catch { return undefined; }
    };

    for (const ind of indicators) {
      const chipEl      = document.getElementById(`chart-chip-val-${ind.id}`) as HTMLElement | null;
      const drawerActive = drawerOpen && activeIndicatorId === ind.id;

      const setDrawer = (key: string, text: string, color?: string) => {
        const el = document.getElementById(`chart-drawer-val-${key}`) as HTMLElement | null;
        if (!el) return;
        el.textContent = text;
        if (color !== undefined) el.style.color = color;
      };

      switch (ind.type) {
        case 'ema': case 'sma': case 'wma': {
          const v = getVal(ind.id);
          if (v === undefined && !isRevert) break;
          const text = v !== undefined
            ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : (indicatorValues[ind.id] ?? '');
          if (chipEl) chipEl.textContent = text ? `· ${text}` : '';
          if (drawerActive) setDrawer(ind.id, text || '—');
          break;
        }
        case 'rsi': {
          const v = getVal(ind.id);
          if (v === undefined && !isRevert) break;
          const text = v !== undefined ? v.toFixed(2) : (indicatorValues[ind.id] ?? '');
          if (chipEl) chipEl.textContent = text ? `· ${text}` : '';
          if (drawerActive) setDrawer(ind.id, text || '—');
          break;
        }
        case 'atr': {
          const v = getVal(ind.id);
          if (v === undefined && !isRevert) break;
          const text = v !== undefined ? v.toFixed(2) : (indicatorValues[ind.id] ?? '');
          if (chipEl) chipEl.textContent = text ? `· ${text}` : '';
          if (drawerActive) setDrawer(ind.id, text || '—');
          break;
        }
        case 'bb': {
          const mid   = getVal(ind.id);
          const upper = getVal(`${ind.id}-upper`);
          const lower = getVal(`${ind.id}-lower`);
          if (mid === undefined && upper === undefined && lower === undefined && !isRevert) break;
          const fBB = (v: number | undefined, fallbackKey: string) =>
            v !== undefined
              ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
              : (indicatorValues[fallbackKey] ?? '');
          const parts = [
            fBB(upper, `${ind.id}-upper`),
            fBB(mid,   ind.id),
            fBB(lower, `${ind.id}-lower`),
          ].filter(Boolean);
          if (chipEl) chipEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '';
          if (drawerActive) {
            setDrawer(`${ind.id}-upper`,  fBB(upper, `${ind.id}-upper`)  || '—');
            setDrawer(`${ind.id}-middle`, fBB(mid,   ind.id)             || '—');
            setDrawer(`${ind.id}-lower`,  fBB(lower, `${ind.id}-lower`)  || '—');
          }
          break;
        }
        case 'macd': {
          const macdV = getVal(ind.id);
          const sigV  = getVal(`${ind.id}-signal`);
          const histV = getVal(`${ind.id}-hist`);
          if (macdV === undefined && !isRevert) break;
          const fM = (v: number | undefined, fbKey: string) =>
            v !== undefined ? (v >= 0 ? '+' : '') + v.toFixed(2) : (indicatorValues[fbKey] ?? '');
          const parts = [fM(macdV, ind.id), fM(sigV, `${ind.id}-signal`), fM(histV, `${ind.id}-hist`)].filter(Boolean);
          if (chipEl) chipEl.textContent = parts.length ? `· ${parts.join('  ')}` : '';
          if (drawerActive) {
            setDrawer(ind.id,               fM(macdV, ind.id)                  || '—');
            setDrawer(`${ind.id}-signal`,   fM(sigV,  `${ind.id}-signal`)      || '—');
            const histEl = document.getElementById(`chart-drawer-val-${ind.id}-hist`) as HTMLElement | null;
            if (histEl) {
              histEl.textContent = histV !== undefined ? fM(histV, `${ind.id}-hist`) : '—';
              if (histV !== undefined) histEl.style.color = histV >= 0 ? '#3fb950' : '#f85149';
            }
          }
          break;
        }
        case 'stoch': {
          const kV = getVal(ind.id);
          const dV = getVal(`${ind.id}-d`);
          if (kV === undefined && !isRevert) break;
          const fS = (v: number | undefined, fbKey: string) =>
            v !== undefined ? v.toFixed(2) : (indicatorValues[fbKey] ?? '');
          const parts = [fS(kV, ind.id), fS(dV, `${ind.id}-d`)].filter(Boolean);
          if (chipEl) chipEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '';
          if (drawerActive) {
            setDrawer(ind.id,        fS(kV, ind.id)        || '—');
            setDrawer(`${ind.id}-d`, fS(dV, `${ind.id}-d`) || '—');
          }
          break;
        }
        case 'obv': case 'volume': {
          const v = getVal(ind.id);
          if (v === undefined && !isRevert) break;
          const text = v !== undefined
            ? (v < 0 ? '-' : '') + fmtVol(Math.abs(v))
            : (indicatorValues[ind.id] ?? '');
          if (chipEl) chipEl.textContent = text ? `· ${text}` : '';
          if (drawerActive) setDrawer(ind.id, text || '—');
          break;
        }
      }
    }
  }, [candles, indicators, indicatorValues, drawerOpen, activeIndicatorId]);

  // Keep ref fresh so CandleChart's internal ref always calls the latest version
  crosshairChangeCbRef.current = handleCrosshairChange;

  // ── Derived ──────────────────────────────────────────────────────────────────

  const activeAsset    = assets.find((a) => a.symbol === symbol);
  const activePairColor = getAssetColor(symbol);
  const activePairLabel = getAssetLabel(symbol);
  void activeAsset; // referenced via assets lookup in load callback
  const tzLabel        = TIMEZONES.find((tz) => tz.value === timezone)?.label ?? timezone;

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#0d1117', color: '#e6edf3' }}>

      {/* ── Topbar ───────────────────────────────────────────────────────── */}
      <div style={{
        height: '44px', display: 'flex', alignItems: 'center',
        padding: '0 12px', borderBottom: '1px solid #21262d',
        background: '#161b22', flexShrink: 0, gap: '8px',
      }}>

        {/* 1. Asset selector pill */}
        <div ref={pickerWrapperRef} style={{ position: 'relative' }}>
          <button
            onClick={() => setPickerOpen((v) => !v)}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              background: '#1c2128', border: '1px solid #30363d',
              borderRadius: '6px', height: '30px', padding: '0 10px', cursor: 'pointer',
            }}
          >
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0, background: activePairColor }} />
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#e6edf3' }}>
              {activePairLabel}
            </span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#7d8590" strokeWidth="2.5"
              style={{ transform: pickerOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>

          {pickerOpen && (
            <div style={{
              position: 'absolute', left: 0, top: 'calc(100% + 4px)', zIndex: 30,
              background: '#111118', border: '1px solid #21262d', borderRadius: '8px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.5)', padding: '4px 0', minWidth: '176px',
            }}>
              {assets.length === 0 ? (
                <div style={{ padding: '12px', fontSize: '12px', color: '#7d8590' }}>Loading assets…</div>
              ) : assets.map((a) => {
                const color = getAssetColor(a.symbol);
                const label = getAssetLabel(a.symbol);
                const name  = getAssetName(a.symbol);
                return (
                  <button key={a.symbol}
                    onClick={() => { setSymbol(a.symbol); setPickerOpen(false); }}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '8px 12px', background: symbol === a.symbol ? 'rgba(0,229,195,0.08)' : 'transparent',
                      border: 'none', cursor: 'pointer', textAlign: 'left',
                    }}
                    onMouseEnter={(e) => { if (symbol !== a.symbol) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'; }}
                    onMouseLeave={(e) => { if (symbol !== a.symbol) (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; }}
                  >
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#e6edf3', lineHeight: '1.2' }}>{label}</div>
                      <div style={{ fontSize: '10px', color: '#7d8590', lineHeight: '1.2' }}>{name}</div>
                    </div>
                    {symbol === a.symbol && (
                      <svg style={{ marginLeft: 'auto', flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#00e5c3" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Timeframe group pill */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '2px',
          background: '#1c2128', border: '1px solid #30363d',
          borderRadius: '6px', height: '30px', padding: '2px',
        }}>
          {TIMEFRAMES.map((tf) => (
            <button key={tf} onClick={() => setTimeframe(tf)}
              style={{
                fontSize: '12px', fontWeight: timeframe === tf ? 600 : 500,
                color: timeframe === tf ? '#0d1117' : '#7d8590',
                background: timeframe === tf ? '#00e5c3' : 'transparent',
                border: 'none', borderRadius: '4px', height: '22px',
                padding: '0 8px', cursor: 'pointer', transition: 'all 0.12s',
              }}
            >
              {tf}
            </button>
          ))}
        </div>

        {/* 3. Vertical divider */}
        <div style={{ width: '1px', height: '20px', background: '#21262d', flexShrink: 0 }} />

        {/* 4. OHLCV row */}
        {lastCandle && (() => {
          const { open, high, low, close, volume } = lastCandle;
          const change    = close - open;
          const changePct = open !== 0 ? (change / open) * 100 : 0;
          const isUp      = close >= open;
          const sign      = isUp ? '+' : '';
          const valColor  = isUp ? '#3fb950' : '#f85149';
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontFamily: 'monospace', fontSize: '12px' }}>
              <span><span style={{ fontSize: '11px', color: '#7d8590' }}>O </span><span id="chart-ohlcv-o" style={{ color: valColor, fontWeight: 500 }}>{fmt(open)}</span></span>
              <span><span style={{ fontSize: '11px', color: '#7d8590' }}>H </span><span id="chart-ohlcv-h" style={{ color: valColor, fontWeight: 500 }}>{fmt(high)}</span></span>
              <span><span style={{ fontSize: '11px', color: '#7d8590' }}>L </span><span id="chart-ohlcv-l" style={{ color: valColor, fontWeight: 500 }}>{fmt(low)}</span></span>
              <span><span style={{ fontSize: '11px', color: '#7d8590' }}>C </span><span id="chart-ohlcv-c" style={{ color: valColor, fontWeight: 500 }}>{fmt(close)}</span></span>
              <span><span style={{ fontSize: '11px', color: '#7d8590' }}>V </span><span id="chart-ohlcv-v" style={{ color: '#7d8590', fontWeight: 500 }}>{fmtVol(volume)}</span></span>
              <span id="chart-ohlcv-badge" style={{
                background: isUp ? '#1a2e1a' : '#2e1a1a',
                border: `1px solid ${valColor}`,
                borderRadius: '4px', padding: '2px 7px',
                fontSize: '11px', fontWeight: 600, color: valColor,
              }}>
                {sign}{fmt(change)} ({sign}{changePct.toFixed(2)}%)
              </span>
            </div>
          );
        })()}

        {/* 5. Timezone pill */}
        <div ref={tzWrapperRef} style={{ position: 'relative', marginLeft: 'auto' }}>
          <button
            onClick={() => setTzOpen((v) => !v)}
            style={{
              display: 'flex', alignItems: 'center', gap: '5px',
              background: '#1c2128', border: `1px solid ${tzOpen ? '#00e5c3' : '#30363d'}`,
              borderRadius: '6px', height: '26px', padding: '0 8px',
              fontSize: '11px', color: tzOpen ? '#e6edf3' : '#7d8590', cursor: 'pointer',
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/>
              <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
              <path d="M2 12h20"/>
            </svg>
            <span style={{ maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {fmtTimezone(tzLabel)}
            </span>
          </button>

          {tzOpen && (
            <div style={{
              position: 'absolute', right: 0, top: 'calc(100% + 4px)', zIndex: 40,
              background: '#111118', border: '1px solid #21262d', borderRadius: '8px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.5)', padding: '4px 0',
              minWidth: '200px', maxHeight: '320px', overflowY: 'auto',
            }}>
              {TIMEZONES.map((tz) => (
                <button key={tz.label}
                  onClick={() => { setTimezone(tz.value); setTzOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: '8px', padding: '6px 12px',
                    background: timezone === tz.value && TIMEZONES.find((t) => t.value === timezone)?.label === tz.label
                      ? 'rgba(0,229,195,0.08)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left',
                    fontSize: '12px', color: '#7d8590',
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)';
                    (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3';
                  }}
                  onMouseLeave={(e) => {
                    const isAct = timezone === tz.value && TIMEZONES.find((t) => t.value === timezone)?.label === tz.label;
                    (e.currentTarget as HTMLButtonElement).style.background = isAct ? 'rgba(0,229,195,0.08)' : 'transparent';
                    (e.currentTarget as HTMLButtonElement).style.color = '#7d8590';
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tz.label}</span>
                  {timezone === tz.value && TIMEZONES.find((t) => t.value === timezone)?.label === tz.label && (
                    <svg style={{ flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#00e5c3" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6. Refresh icon button */}
        <button
          onClick={() => void load()}
          title="Refresh"
          style={{
            width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: '#1c2128', border: '1px solid #30363d', borderRadius: '5px',
            color: '#7d8590', cursor: 'pointer', flexShrink: 0,
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = '#21262d';
            (e.currentTarget as HTMLButtonElement).style.color = '#e6edf3';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = '#1c2128';
            (e.currentTarget as HTMLButtonElement).style.color = '#7d8590';
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
          </svg>
        </button>
      </div>

      {/* ── Indicator bar ─────────────────────────────────────────────────── */}
      <style>{`.chart-chips-scroll::-webkit-scrollbar{display:none}.chart-chips-scroll{scrollbar-width:none;-ms-overflow-style:none}`}</style>
      <div style={{
        height: '36px', display: 'flex', alignItems: 'center',
        padding: '0 12px', borderBottom: '1px solid #21262d',
        background: '#0d1117', flexShrink: 0, overflow: 'hidden',
      }}>
        <span style={{
          fontSize: '11px', fontWeight: 600, color: '#3d444d',
          letterSpacing: '0.5px', textTransform: 'uppercase',
          marginRight: '4px', flexShrink: 0,
        }}>
          Indicators
        </span>

        {/* Scrollable chips area */}
        <div
          className="chart-chips-scroll"
          style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'hidden',
            paddingRight: '6px',
          }}
        >
          {indicators.map((ind) => (
            <IndicatorChip
              key={ind.id}
              label={formatLabel(ind)}
              color={formatColor(ind)}
              value={indicatorValues[ind.id]}
              valueId={`chart-chip-val-${ind.id}`}
              active={activeIndicatorId === ind.id && drawerOpen}
              onClick={() => handleChipClick(ind.id)}
              onRemove={() => {
                setIndicators(indicators.filter((i) => i.id !== ind.id));
                if (activeIndicatorId === ind.id) {
                  setDrawerOpen(false);
                  setActiveIndicatorId(null);
                }
              }}
            />
          ))}
        </div>

        <button
          onClick={handleAddClick}
          style={{
            display: 'flex', alignItems: 'center',
            background: 'transparent', border: '1px dashed #30363d',
            borderRadius: '5px', padding: '3px 10px', height: '24px',
            fontSize: '11px', color: '#7d8590', cursor: 'pointer',
            gap: '4px', flexShrink: 0, marginLeft: '4px',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = '#00e5c3';
            (e.currentTarget as HTMLButtonElement).style.color = '#00e5c3';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d';
            (e.currentTarget as HTMLButtonElement).style.color = '#7d8590';
          }}
        >
          + Add indicator
        </button>
      </div>

      {/* ── Chart row: canvas + drawer ────────────────────────────────────── */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

        {/* Chart area */}
        <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
          {error && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
              <div style={{ textAlign: 'center' }}>
                <p style={{ color: '#f85149', fontSize: '14px', marginBottom: '8px' }}>{error}</p>
                <button
                  onClick={() => void load()}
                  style={{ fontSize: '12px', color: '#00e5c3', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {loading && !error && (
            <div className="absolute inset-0 flex items-center justify-center z-10 bg-[var(--bg)]/80">
              <div className="w-6 h-6 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!error && candles.length > 0 && !loading && (
            <CandleChart
              key={`${symbol}-${timeframe}`}
              candles={candles}
              indicators={visibleIndicators}
              timezone={timezone}
              fitTrigger={fitTrigger}
              onCrosshairChange={handleCrosshairChange}
              seriesMapRef={seriesMapRef}
            />
          )}

          {!loading && !error && candles.length === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <p style={{ color: '#7d8590', fontSize: '14px' }}>No candle data yet — backfill may still be running</p>
            </div>
          )}
        </div>

        {/* Indicator drawer */}
        <IndicatorDrawer
          open={drawerOpen}
          mode={drawerMode}
          activeIndicatorId={activeIndicatorId}
          indicators={indicators}
          visibility={visibility}
          onClose={handleDrawerClose}
          onAdd={handleDrawerAdd}
          onUpdate={handleDrawerUpdate}
          onToggleVisibility={toggleVisibility}
          seriesMapRef={seriesMapRef}
        />
      </div>
    </div>
  );
}
