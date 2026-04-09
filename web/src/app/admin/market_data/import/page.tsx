'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';

// ─── Config ───────────────────────────────────────────────────────────────────
const CHUNK_SIZE  = 100;
const BATCH_LABEL = 100;
const CATEGORIES  = ['crypto', 'stocks', 'forex', 'commodities'];
const MARKETS     = ['spot', 'futures', 'margin', 'cfd'];
const PROVIDERS_FETCH = [
  { value: 'twelvedata', label: 'Twelve Data' },
  { value: 'fcsapi',     label: 'FCS API'      },
];

// ─── Types ────────────────────────────────────────────────────────────────────
interface ImportRow {
  open_time: number; close_time: number;
  open: string; high: string; low: string; close: string;
  volume: string; quote_volume: string; count: number;
  taker_buy_volume: string; taker_buy_quote_volume: string;
}
interface ParsedFile {
  name: string; rows: ImportRow[]; error: string | null; detectedSymbol: string | null;
}
interface ImportResult { inserted: number; skipped: number; total: number; }

// ─── Helpers ──────────────────────────────────────────────────────────────────
function extractSymbolFromFilename(filename: string): string | null {
  const match = filename.match(/^([A-Z0-9]+)-\d/i);
  return match ? match[1]!.toUpperCase() : null;
}

function parseCSV(text: string): { rows: ImportRow[]; error: string | null } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return { rows: [], error: 'File is empty' };
  const startIdx = isNaN(Number(lines[0]!.split(',')[0])) ? 1 : 0;
  const dataLines = lines.slice(startIdx);
  if (dataLines.length === 0) return { rows: [], error: 'No data rows found' };
  const rows: ImportRow[] = [];
  for (const line of dataLines) {
    const cols = line.split(',');
    if (cols.length < 11) continue;
    const open_time = Number(cols[0]);
    if (isNaN(open_time)) continue;
    rows.push({
      open_time, open: cols[1]!.trim(), high: cols[2]!.trim(),
      low: cols[3]!.trim(), close: cols[4]!.trim(), volume: cols[5]!.trim(),
      close_time: Number(cols[6]), quote_volume: cols[7]!.trim(),
      count: Number(cols[8]), taker_buy_volume: cols[9]!.trim(),
      taker_buy_quote_volume: cols[10]!.trim(),
    });
  }
  if (rows.length === 0) return { rows: [], error: 'No valid rows parsed' };
  return { rows, error: null };
}

async function postImport(payload: {
  category: string; provider: string; market: string; symbol: string; rows: ImportRow[];
}): Promise<ImportResult> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('screener_token') : null;
  const res = await fetch('/api/backend/candles/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  return res.json() as Promise<ImportResult>;
}

// ─── Upload Tab ───────────────────────────────────────────────────────────────
function UploadTab() {
  const [category,  setCategory]  = useState('crypto');
  const [provider,  setProvider]  = useState('binance');
  const [market,    setMarket]    = useState('futures');
  const [files,     setFiles]     = useState<ParsedFile[]>([]);
  const [dragging,  setDragging]  = useState(false);
  const [status,    setStatus]    = useState<'idle' | 'importing' | 'done' | 'error'>('idle');
  const [progress,  setProgress]  = useState(0);
  const [processed, setProcessed] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [result,    setResult]    = useState<ImportResult | null>(null);
  const [errorMsg,  setErrorMsg]  = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback((fileList: FileList | null) => {
    if (!fileList) return;
    const next: ParsedFile[] = [];
    let parsed = 0;
    const total = fileList.length;
    Array.from(fileList).forEach((file) => {
      if (!file.name.endsWith('.csv')) {
        next.push({ name: file.name, rows: [], error: 'Not a .csv file', detectedSymbol: null });
        parsed++;
        if (parsed === total) setFiles((prev) => [...prev, ...next]);
        return;
      }
      const detectedSymbol = extractSymbolFromFilename(file.name);
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = (e.target?.result as string) ?? '';
        const { rows, error } = parseCSV(text);
        const fileError = error ?? (detectedSymbol === null ? 'Cannot detect symbol from filename' : null);
        next.push({ name: file.name, rows, error: fileError, detectedSymbol });
        parsed++;
        if (parsed === total) setFiles((prev) => [...prev, ...next]);
      };
      reader.readAsText(file);
    });
  }, []);

  const handleImport = async () => {
    const validFiles = files.filter((f) => f.error === null && f.rows.length > 0 && f.detectedSymbol);
    if (validFiles.length === 0) { setErrorMsg('No valid files to import'); return; }

    const grouped = new Map<string, ImportRow[]>();
    for (const f of validFiles) {
      const sym = f.detectedSymbol!;
      if (!grouped.has(sym)) grouped.set(sym, []);
      grouped.get(sym)!.push(...f.rows);
    }
    const total = validFiles.reduce((acc, f) => acc + f.rows.length, 0);

    setStatus('importing'); setTotalRows(total); setProcessed(0);
    setProgress(0); setResult(null); setErrorMsg(null);

    let cumInserted = 0, cumSkipped = 0, cumProcessed = 0;
    try {
      for (const [sym, rows] of grouped.entries()) {
        const chunkSize = rows.length > BATCH_LABEL ? CHUNK_SIZE : rows.length;
        for (let i = 0; i < rows.length; i += chunkSize) {
          const chunk = rows.slice(i, i + chunkSize);
          const res = await postImport({ category, provider, market, symbol: sym, rows: chunk });
          cumInserted += res.inserted; cumSkipped += res.skipped; cumProcessed += chunk.length;
          setProcessed(cumProcessed);
          setProgress(Math.round((cumProcessed / total) * 100));
        }
      }
      setResult({ inserted: cumInserted, skipped: cumSkipped, total });
      setStatus('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed');
      setStatus('error');
    }
  };

  const canImport = files.some((f) => f.error === null && f.rows.length > 0 && f.detectedSymbol)
    && status !== 'importing';

  return (
    <div>
      <Card className="mb-5">
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Provider</label>
            <select value={provider} onChange={(e) => setProvider(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              <option value="binance">binance</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Market</label>
            <select value={market} onChange={(e) => setMarket(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              {MARKETS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>
      </Card>

      {/* Drop zone */}
      <div
        onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onClick={() => fileInputRef.current?.click()}
        className={[
          'mb-5 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 cursor-pointer transition-colors',
          dragging ? 'border-indigo-400 bg-indigo-600/10' : 'border-[var(--border)] hover:border-indigo-500/60 hover:bg-white/[0.02]',
        ].join(' ')}
      >
        <svg className={`w-8 h-8 ${dragging ? 'text-indigo-400' : 'text-[var(--text-muted)]'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <p className="text-sm font-medium text-[var(--text)]">Drag &amp; drop CSV files here</p>
        <p className="text-xs text-[var(--text-muted)]">or click to browse · multiple files supported · symbol auto-detected from filename</p>
        <input ref={fileInputRef} type="file" accept=".csv" multiple className="hidden"
          onChange={(e) => handleFiles(e.target.files)}/>
      </div>

      {/* File list */}
      {files.length > 0 && (
        <Card className="mb-5">
          <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide mb-3">Selected files</p>
          <ul className="space-y-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                {f.error
                  ? <svg className="w-4 h-4 text-red-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                  : <svg className="w-4 h-4 text-green-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
                }
                <span className="flex-1 font-mono text-xs text-[var(--text)] truncate">
                  {f.name}
                  {f.detectedSymbol
                    ? <span style={{ fontSize: '11px', color: '#00e5c3', fontFamily: 'monospace', background: '#0d2420', border: '1px solid rgba(0,229,195,0.5)', borderRadius: '4px', padding: '1px 6px', marginLeft: '6px' }}>{f.detectedSymbol}</span>
                    : <span style={{ fontSize: '11px', color: '#f85149', fontFamily: 'monospace', background: 'rgba(248,81,73,0.08)', border: '1px solid rgba(248,81,73,0.3)', borderRadius: '4px', padding: '1px 6px', marginLeft: '6px' }}>Symbol unknown</span>
                  }
                </span>
                {f.error
                  ? <span className="text-xs text-red-400 shrink-0">{f.error}</span>
                  : <span className="text-xs text-[var(--text-muted)] shrink-0 tabular-nums">{f.rows.length.toLocaleString()} rows</span>
                }
                <button
                  onClick={(e) => { e.stopPropagation(); setFiles((prev) => prev.filter((_, j) => j !== i)); }}
                  className="text-[var(--text-muted)] hover:text-red-400 transition-colors shrink-0"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <button
        onClick={() => void handleImport()}
        disabled={!canImport}
        className={[
          'px-5 py-2.5 rounded-lg text-sm font-medium transition-colors mb-5',
          canImport ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'bg-[var(--surface)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border)]',
        ].join(' ')}
      >
        {status === 'importing' ? 'Importing…' : 'Import'}
      </button>

      {(status === 'importing' || status === 'done') && (
        <Card className="mb-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wide">
              {status === 'done' ? 'Complete' : 'Progress'}
            </span>
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              {processed.toLocaleString()} / {totalRows.toLocaleString()}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--bg)] overflow-hidden mb-3">
            <div className="h-full rounded-full bg-indigo-500 transition-all duration-300" style={{ width: `${progress}%` }}/>
          </div>
          <div className="text-xs text-[var(--text-muted)]">{progress}%</div>
          {status === 'done' && result && (
            <div className="mt-3 flex items-center gap-6 text-sm">
              <span className="flex items-center gap-1.5 text-green-400">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
                Inserted: <strong className="tabular-nums">{result.inserted.toLocaleString()}</strong>
              </span>
              <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                Skipped: <strong className="tabular-nums">{result.skipped.toLocaleString()}</strong>
              </span>
            </div>
          )}
        </Card>
      )}

      {status === 'error' && errorMsg && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">{errorMsg}</div>
      )}
    </div>
  );
}

// ─── Fetch Tab ────────────────────────────────────────────────────────────────
function FetchTab() {
  const [provider, setProvider] = useState('twelvedata');
  const [symbol,   setSymbol]   = useState('XAU/USD');
  const [dbSymbol, setDbSymbol] = useState('XAUUSD');
  const [interval, setInterval] = useState('1h');
  const [from,     setFrom]     = useState('');
  const [to,       setTo]       = useState('');
  const [category, setCategory] = useState('commodities');
  const [market,   setMarket]   = useState('spot');
  const [status,   setStatus]   = useState<'idle' | 'fetching' | 'done' | 'error'>('idle');
  const [result,   setResult]   = useState<ImportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const daysDiff = from && to
    ? Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24))
    : 0;

  const fcsRangeWarning = provider === 'fcsapi' && daysDiff > 30
    ? `Range ${daysDiff} days may exceed available data. Recommended max: 30 days.`
    : null;

  const canFetch = symbol.trim() !== ''
    && dbSymbol.trim() !== ''
    && from !== ''
    && to !== ''
    && status !== 'fetching';

  const handleFetch = async () => {
    setStatus('fetching'); setResult(null); setErrorMsg(null);
    try {
      const token = localStorage.getItem('screener_token');
      const res = await fetch('/api/backend/candles/fetch-from-provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          provider_name: provider,
          symbol:        symbol.trim(),
          db_symbol:     dbSymbol.trim(),
          interval,
          from,
          to,
          category,
          market,
        }),
      });
      const data = await res.json() as {
        inserted?: number; skipped?: number; total?: number; error?: string; detail?: string;
      };
      if (!res.ok) throw new Error(data.error ?? data.detail ?? res.statusText);
      setResult({ inserted: data.inserted ?? 0, skipped: data.skipped ?? 0, total: data.total ?? 0 });
      setStatus('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fetch failed');
      setStatus('error');
    }
  };

  return (
    <div>
      <Card className="mb-5">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Provider</label>
            <select
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                if (e.target.value === 'fcsapi') {
                  setSymbol('XAUUSD');
                  setDbSymbol('XAUUSD');
                  setCategory('commodities');
                  setMarket('cfd');
                }
                if (e.target.value === 'twelvedata') {
                  setSymbol('XAU/USD');
                  setDbSymbol('XAUUSD');
                  setCategory('commodities');
                  setMarket('spot');
                }
              }}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              {PROVIDERS_FETCH.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
              Symbol <span className="normal-case opacity-60">(provider format)</span>
            </label>
            <input type="text" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="XAU/USD"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none font-mono"/>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">
              DB Symbol <span className="normal-case opacity-60">(stored as)</span>
            </label>
            <input type="text" value={dbSymbol} onChange={(e) => setDbSymbol(e.target.value.toUpperCase())} placeholder="XAUUSD"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none font-mono"/>
          </div>
          {provider === 'fcsapi' && (
            <div className="col-span-2 rounded-lg bg-blue-500/10 border border-blue-500/30 px-4 py-3 text-sm text-blue-400">
              ℹ️ FCS API fetches up to 3 pages × 300 candles. Date range is filtered client-side. Maximum recommended range: 30 days.
            </div>
          )}
          {fcsRangeWarning && (
            <div className="col-span-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-sm text-amber-400">
              ⚠️ {fcsRangeWarning}
            </div>
          )}
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">From</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"/>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">To</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none"/>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Interval</label>
            <select value={interval} onChange={(e) => setInterval(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              <option value="1h">1h</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5 font-medium uppercase tracking-wide">Market</label>
            <select value={market} onChange={(e) => setMarket(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] focus:border-indigo-500 outline-none">
              {MARKETS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>
      </Card>

      <button
        onClick={() => void handleFetch()}
        disabled={!canFetch}
        className={[
          'px-5 py-2.5 rounded-lg text-sm font-medium transition-colors mb-5',
          canFetch ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'bg-[var(--surface)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border)]',
        ].join(' ')}
      >
        {status === 'fetching' ? 'Fetching…' : 'Fetch & Import'}
      </button>

      {status === 'done' && result && (
        <Card className="mb-5">
          <div className="flex items-center gap-6 text-sm">
            <span className="flex items-center gap-1.5 text-green-400">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
              Inserted: <strong className="tabular-nums">{result.inserted.toLocaleString()}</strong>
            </span>
            <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
              Skipped: <strong className="tabular-nums">{result.skipped.toLocaleString()}</strong>
            </span>
            <span className="text-[var(--text-muted)]">
              Total: <strong className="tabular-nums">{result.total.toLocaleString()}</strong>
            </span>
          </div>
        </Card>
      )}

      {status === 'error' && errorMsg && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">{errorMsg}</div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function MarketDataImportPage() {
  const [tab, setTab] = useState<'upload' | 'fetch'>('upload');

  return (
    <>
      <Topbar
        title="Import Data"
        subtitle="Upload CSV files or fetch from external providers"
      />

      <div className="p-6 max-w-2xl">
        {/* Tab switcher */}
        <div className="flex gap-1 mb-6 bg-[var(--surface)] border border-[var(--border)] rounded-lg p-1 w-fit">
          <button
            onClick={() => setTab('upload')}
            className={[
              'px-4 py-2 rounded-md text-sm font-medium transition-colors',
              tab === 'upload'
                ? 'bg-[var(--bg)] text-[var(--text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]',
            ].join(' ')}
          >
            Upload CSV
          </button>
          <button
            onClick={() => setTab('fetch')}
            className={[
              'px-4 py-2 rounded-md text-sm font-medium transition-colors',
              tab === 'fetch'
                ? 'bg-[var(--bg)] text-[var(--text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]',
            ].join(' ')}
          >
            Fetch from API
          </button>
        </div>

        {tab === 'upload' ? <UploadTab /> : <FetchTab />}
      </div>
    </>
  );
}
