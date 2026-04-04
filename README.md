# Screener App — Signal Alert Engine

Backend MVP untuk mendeteksi sinyal teknikal pada Binance Futures dan mengirim notifikasi ke Telegram.

---

## Arsitektur Singkat

```
┌─────────────────────────────────────────────────────────┐
│                      index.ts                           │
│            (entry point + graceful shutdown)            │
└────────────┬────────────────────────┬───────────────────┘
             │                        │
     ┌───────▼──────┐       ┌─────────▼────────┐
     │   Scanner    │       │   HTTP Server    │
     │  (worker)    │       │ /health /status  │
     └───────┬──────┘       └──────────────────┘
             │
     ┌───────▼──────────────────────────────────┐
     │            BinanceFeed                   │
     │  REST bootstrap → WebSocket stream       │
     │  reconnect with exponential backoff      │
     └───────┬──────────────────────────────────┘
             │ onCandleClosed (closed candles only)
     ┌───────▼──────────────────────────────────┐
     │         Indicator Engine (EMA)           │
     │  calcInitialEma → updateEma incremental  │
     └───────┬──────────────────────────────────┘
             │
     ┌───────▼──────────────────────────────────┐
     │          Signal Detector                 │
     │  detectCross → composeCrossSignal        │
     └───────┬──────────────────────────────────┘
             │
     ┌───────▼──────────────────────────────────┐
     │          Redis / In-Memory Dedup         │
     │  markEventIfNew — atomic SET NX          │
     └───────┬──────────────────────────────────┘
             │ if new event
     ┌───────▼──────────────────────────────────┐
     │        Alert Dispatcher                  │
     │  insertSignalEvent (PostgreSQL)          │
     │  sendTelegramMessage (with retry)        │
     │  insertDelivery (PostgreSQL)             │
     └──────────────────────────────────────────┘
```

---

## System Dependencies

| Dependency | Minimum | Install (macOS) | Required? |
|---|---|---|---|
| Node.js | 20 | `brew install node` | **Yes** |
| Redis | 7 | `brew install redis` | Optional (see dev flags) |
| PostgreSQL | 14 | `brew install postgresql@16` | Optional (see dev flags) |
| Telegram Bot | — | [@BotFather](https://t.me/BotFather) | Optional (see dev flags) |

---

## Setup Mac — Langkah Lengkap

### 1. Install Homebrew (jika belum ada)

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

### 2. Install Node.js

```bash
brew install node
node --version   # harus >= 20
```

### 3. Install Redis

```bash
brew install redis
brew services start redis
redis-cli ping   # harus reply: PONG
```

### 4. Install PostgreSQL

```bash
brew install postgresql@16

# Tambahkan ke PATH (ikuti instruksi brew, atau jalankan ini):
echo 'export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

brew services start postgresql@16

# Verifikasi:
psql --version
createdb --version
```

### 5. Install Node dependencies

```bash
cd /path/to/ScreenerApp
npm install
```

### 6. Setup `.env`

```bash
cp .env.example .env
```

Edit `.env` dengan nilai yang sesuai:

```env
DATABASE_URL=postgresql://localhost:5432/screener_db
REDIS_URL=redis://localhost:6379
TELEGRAM_BOT_TOKEN=123456789:AAxxxxxxxxxxxxxxxxx
TELEGRAM_CHAT_ID=-1001234567890
DEFAULT_SYMBOL=BTCUSDT
DEFAULT_TIMEFRAME=1m
DEFAULT_EMA_FAST=9
DEFAULT_EMA_SLOW=21
APP_TIMEZONE=Asia/Jakarta
PORT=3000
```

> **Catatan**: `DATABASE_URL` tanpa user/password (`postgresql://localhost:5432/screener_db`) bekerja di macOS jika kamu menggunakan peer authentication default Homebrew PostgreSQL.

### 7. Buat database

```bash
createdb screener_db
```

Verifikasi:

```bash
psql -d screener_db -c '\dt'   # harus terhubung (belum ada tabel)
```

### 8. Jalankan migration

```bash
npm run migrate
```

Atau manual:

```bash
psql -d screener_db -f migrations/001_init.sql
```

Verifikasi tabel terbuat:

```bash
psql -d screener_db -c '\dt'
# Harus muncul: scanner_configs, signal_events, telegram_deliveries
```

### 9. Jalankan app

```bash
npm run dev
```

Atau dengan auto-reload:

```bash
npm run dev:watch
```

Cek health:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/status
```

---

## Mode Dev Tanpa Redis / PostgreSQL / Telegram

Jika kamu belum menyiapkan semua dependency, kamu bisa menjalankan app dalam mode development dengan menonaktifkan dependency tertentu via env flags.

### Mode paling minimal (tidak perlu Redis, PostgreSQL, atau Telegram)

Tambahkan ke `.env`:

```env
DRY_RUN=true
REDIS_DISABLED=true
```

Dengan konfigurasi ini:
- App tetap connect ke Binance WebSocket dan menghitung EMA
- Signal yang terdeteksi hanya **di-log ke terminal**, tidak dikirim ke Telegram
- EMA state disimpan di memori (hilang saat restart)
- Tidak ada akses ke database atau Redis

### Menonaktifkan dependency satu per satu

```env
# Hanya nonaktifkan Redis (EMA state pakai in-memory Map)
REDIS_DISABLED=true

# Hanya nonaktifkan PostgreSQL (signal tidak dipersist)
POSTGRES_DISABLED=true

# Hanya nonaktifkan Telegram (alert di-log ke terminal)
TELEGRAM_DISABLED=true
```

### Ringkasan flag behavior

| Flag | Effect |
|---|---|
| `REDIS_DISABLED=true` | Skip Redis; gunakan in-memory dedup dan EMA state |
| `POSTGRES_DISABLED=true` | Skip PostgreSQL; signal tidak dipersist |
| `TELEGRAM_DISABLED=true` | Skip Telegram API; message di-log ke terminal |
| `DRY_RUN=true` | Implies `POSTGRES_DISABLED=true` + `TELEGRAM_DISABLED=true` |

---

## Environment Variables

| Variable | Default | Keterangan |
|---|---|---|
| `DATABASE_URL` | *(required)* | PostgreSQL connection string. Tidak wajib jika `POSTGRES_DISABLED=true` |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection string |
| `BINANCE_FUTURES_WS_URL` | `wss://fstream.binance.com/ws` | Binance Futures WebSocket base URL |
| `BINANCE_FUTURES_REST_URL` | `https://fapi.binance.com` | Binance Futures REST base URL |
| `TELEGRAM_BOT_TOKEN` | *(optional)* | Token dari @BotFather. Wajib jika `TELEGRAM_DISABLED` tidak `true`. Missing credential → log error, no crash |
| `TELEGRAM_CHAT_ID` | *(optional)* | Chat ID tujuan alert. Wajib jika `TELEGRAM_DISABLED` tidak `true` |
| `DEFAULT_SYMBOL` | `BTCUSDT` | Symbol yang di-scan |
| `DEFAULT_TIMEFRAME` | `1m` | Timeframe kline |
| `DEFAULT_EMA_FAST` | `9` | Period EMA cepat |
| `DEFAULT_EMA_SLOW` | `21` | Period EMA lambat |
| `APP_TIMEZONE` | `Asia/Jakarta` | Timezone untuk format pesan |
| `PORT` | `3000` | Port HTTP server |
| `LOG_LEVEL` | `info` | Log level (info/warn/error/debug) |
| `REDIS_DISABLED` | `false` | Nonaktifkan Redis |
| `POSTGRES_DISABLED` | `false` | Nonaktifkan PostgreSQL |
| `TELEGRAM_DISABLED` | `false` | `true` = log alerts only. `false` (default) = send via Telegram API |
| `DRY_RUN` | `false` | Implies `POSTGRES_DISABLED=true`. Does **not** suppress Telegram — set `TELEGRAM_DISABLED=true` separately |

---

## Endpoint HTTP

### `GET /health`

```json
{ "status": "ok", "ts": "2026-04-02T03:31:00.000Z" }
```

### `GET /status`

```json
{
  "scanner": {
    "symbol": "BTCUSDT",
    "timeframe": "1m",
    "emaFast": 9,
    "emaSlow": 21
  },
  "dependencies": {
    "redis":    { "enabled": true, "ready": true },
    "postgres": { "enabled": true, "ready": true },
    "telegram": { "enabled": true }
  },
  "flags": {
    "redisDisabled": false,
    "postgresDisabled": false,
    "telegramDisabled": false,
    "dryRun": false
  },
  "feed": {
    "wsConnected": true,
    "lastCandleCloseTime": "2026-04-02T03:30:59.999Z"
  },
  "emaState": { "fast": 83401.2312, "slow": 83398.5441 },
  "lastSignalKey": "signal:BTCUSDT:1m:1712024460000:bullish_cross",
  "recentSignals": [...]
}
```

---

## Contoh Alert Telegram

**Bullish Cross:**
```
🟢 BTCUSDT 1m
Bullish EMA Cross
EMA 9 crossed above EMA 21

Price: 83420.50
EMA 9: 83421.2300
EMA 21: 83419.8800
Time: 02/04/2026, 10:31:00 WIB
```

---

## Historical Replay Mode

Replay mode runs the entire engine against a local candle file — no Binance connection, no Redis, no PostgreSQL required. Telegram alerts are **optional and independent**: you can run replay with real Telegram delivery by supplying credentials.

### Quick start (signals logged to terminal only)

```bash
npm run replay
```

### Quick start with real Telegram alerts

```bash
# In .env:
HISTORICAL_REPLAY=true
HISTORICAL_FILE=./data/btcusdt_1m_sample.csv
REPLAY_INTERVAL_MS=100
TELEGRAM_BOT_TOKEN=123456789:AAxxxxxxxxxxxxxxxxx
TELEGRAM_CHAT_ID=-1001234567890
# TELEGRAM_DISABLED is NOT set (defaults to false)
```

```bash
npm run replay
```

Detected EMA crosses will be sent as real Telegram messages during the replay.

### How to get your Telegram credentials

1. Open Telegram, search for `@BotFather`
2. Send `/newbot` and follow the prompts → copy the `BOT_TOKEN`
3. Start a chat with your bot (or add it to a group)
4. Get your chat ID:
   - Personal: send a message to the bot, then visit `https://api.telegram.org/bot<TOKEN>/getUpdates` and look for `chat.id`
   - Group: add `@userinfobot` to the group, it will reply with the group's chat ID (negative number)

This runs with the included sample file (`data/btcusdt_1m_sample.csv`) and default EMA 9/21 settings.

### What it does

1. Reads all candles from the local file
2. Replays them one-by-one through the exact same EMA engine and cross detector
3. Logs each detected signal to the terminal
4. Exits cleanly when all candles are processed

### Sample output

```
=== Screener App — HISTORICAL REPLAY MODE ===
Symbol:    BTCUSDT
Timeframe: 1m
EMA:       9 / 21
File:      ./data/btcusdt_1m_sample.csv
Delay:     100ms per candle
─────────────────────────────────────────────────────
[HistoricalFeed] Loaded 100 candles from: ./data/btcusdt_1m_sample.csv
[HistoricalFeed] Replaying BTCUSDT 1m — delay=100ms
[Scanner] Starting BTCUSDT 1m EMA9/21
[Scanner] EMA initialised — fast=83001.2310 slow=83000.4762
[Scanner] Cross detected: signal:BTCUSDT:1m:1735690919999:bullish_cross
[Telegram] TELEGRAM_DISABLED=true — message suppressed (would send to chatId=):
[Telegram] ---
🟢 <b>BTCUSDT 1m</b>
<b>Bullish EMA Cross</b>
EMA 9 crossed above EMA 21
...
[Scanner] Cross detected: signal:BTCUSDT:1m:1735692479999:bearish_cross
[Scanner] Cross detected: signal:BTCUSDT:1m:1735693679999:bullish_cross
─────────────────────────────────────────────────────
=== Replay finished ===
```

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `HISTORICAL_REPLAY` | `false` | Set `true` to enable replay mode |
| `HISTORICAL_FILE` | `./data/btcusdt_1m_sample.csv` | Path to candle file (`.csv` or `.json`) |
| `REPLAY_INTERVAL_MS` | `100` | Delay in ms between candles. Set `0` for max speed |

### Manual invocation with custom settings

```bash
# Use a custom file and faster speed
HISTORICAL_REPLAY=true \
HISTORICAL_FILE=./data/mydata.csv \
REPLAY_INTERVAL_MS=0 \
DEFAULT_EMA_FAST=12 \
DEFAULT_EMA_SLOW=26 \
npm run dev
```

### Candle file format

**CSV** (recommended):

```csv
timestamp,open,high,low,close,volume
1735689600000,83000.00,83050.00,82950.00,83000.00,125.34
1735689660000,83000.00,83060.00,82960.00,83010.00,98.21
```

- `timestamp` = Unix milliseconds (candle open time)
- Header row is required; column order does not matter
- Lines starting with `#` are treated as comments

**JSON** (alternative):

```json
[
  { "timestamp": 1735689600000, "open": 83000, "high": 83050, "low": 82950, "close": 83000, "volume": 125.34 },
  { "timestamp": 1735689660000, "open": 83000, "high": 83060, "low": 82960, "close": 83010, "volume": 98.21 }
]
```

The sample file `data/btcusdt_1m_sample.csv` contains 100 candles crafted to produce at least 3 signals (bullish → bearish → bullish). Use it as a reference for your own data files.

---

## Run Tests

```bash
npm test
```

---

## Troubleshooting

### `zsh: command not found: createdb`

PostgreSQL CLI belum di-install atau belum di PATH.

```bash
# Install
brew install postgresql@16

# Tambahkan ke PATH
echo 'export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

# Verifikasi
createdb --version
```

---

### `zsh: command not found: psql`

Sama seperti di atas — PostgreSQL CLI belum di PATH.

```bash
echo 'export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
psql --version
```

---

### Redis max retries error (`MaxRetriesPerRequestError`)

Redis tidak jalan atau tidak bisa dihubungi.

**Opsi 1 — Jalankan Redis:**
```bash
brew services start redis
redis-cli ping   # harus reply PONG
```

**Opsi 2 — Nonaktifkan Redis untuk dev:**
```env
# Tambahkan ke .env
REDIS_DISABLED=true
```

---

### `[DB] Cannot connect to PostgreSQL`

PostgreSQL tidak jalan atau database belum dibuat.

```bash
# Start service
brew services start postgresql@16

# Buat database (jika belum ada)
createdb screener_db

# Run migration
npm run migrate
```

**Atau nonaktifkan untuk dev:**
```env
POSTGRES_DISABLED=true
```

---

### `Missing required env var: DATABASE_URL`

`DATABASE_URL` tidak ada di `.env`. Solusi:

1. Pastikan `.env` sudah di-copy dari `.env.example`
2. Isi `DATABASE_URL` dengan connection string yang benar
3. Atau tambahkan `POSTGRES_DISABLED=true` jika belum mau setup PostgreSQL

---

### `Missing required env var: TELEGRAM_BOT_TOKEN`

`TELEGRAM_BOT_TOKEN` tidak ada. Solusi:

1. Buat bot via [@BotFather](https://t.me/BotFather) dan isi token di `.env`
2. Atau tambahkan `TELEGRAM_DISABLED=true` untuk dev tanpa Telegram

---

### App berjalan tapi tidak ada signal masuk

Ini normal. App harus:
1. Bootstrap 200 candle terakhir via REST (butuh waktu beberapa detik)
2. Accumulate cukup candle untuk inisialisasi EMA (minimal `DEFAULT_EMA_SLOW` candle)
3. Setelah EMA ready, menunggu cross terjadi di live market

Cek log untuk:
```
[Scanner] EMA initialised — fast=... slow=...
[Scanner] Cross detected: signal:BTCUSDT:1m:...
```

---

## Checklist — Jalankan Project dari Nol

```
[ ] brew install node                         # Node.js >= 20
[ ] brew install redis                        # Redis
[ ] brew services start redis
[ ] redis-cli ping                            # harus reply PONG
[ ] brew install postgresql@16               # PostgreSQL
[ ] echo '...' >> ~/.zshrc && source ~/.zshrc # tambah pg ke PATH
[ ] brew services start postgresql@16
[ ] psql --version                            # verifikasi CLI tersedia
[ ] createdb --version                        # verifikasi CLI tersedia
[ ] cd ScreenerApp
[ ] npm install
[ ] cp .env.example .env
[ ] # Edit .env: DATABASE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
[ ] createdb screener_db
[ ] npm run migrate
[ ] npm run dev
[ ] curl http://localhost:3000/health         # harus reply {"status":"ok",...}
[ ] curl http://localhost:3000/status         # cek dependencies.redis.ready dan postgres.ready
```

**Mode dev minimal (tanpa Redis/PostgreSQL/Telegram):**

```
[ ] cd ScreenerApp
[ ] npm install
[ ] cp .env.example .env
[ ] # Tambahkan ke .env:
[ ] #   DRY_RUN=true
[ ] #   REDIS_DISABLED=true
[ ] npm run dev
[ ] # Cek log: scanner bootstrap dan EMA initialised
```

---

## Database Schema

### `scanner_configs`
Konfigurasi tiap scanner. Satu baris per (symbol, timeframe).

### `signal_events`
Setiap cross event yang terdeteksi dan lolos dedup. `event_key` UNIQUE constraint sebagai lapis kedua dedup setelah Redis.

### `telegram_deliveries`
Record hasil pengiriman Telegram. Satu baris per (signal_event, chat_id). Siap untuk multi-user.

---

## Roadmap Next Step

### Multi-pair / Multi-timeframe
- Ubah `scanner_configs` sebagai sumber kebenaran: load semua row `enabled = TRUE` lalu spawn satu `Scanner` per row.
- `BinanceFeed` mendukung combined stream.

### Multi-user Subscription
- Tambah tabel `users` dan `subscriptions` (user_id, scanner_config_id).
- `AlertDispatcher` loop tiap subscriber yang aktif.

### Observability
- Structured logging (winston/pino) dengan log level dari env.
- Prometheus metrics: total signals, delivery success rate, WS reconnect count.

### Deployment
- Dockerfile + docker-compose dengan PostgreSQL dan Redis.
- PM2 ecosystem config untuk production bare-metal.

---

## Deploying to Railway

Railway adalah platform pilihan utama untuk menjalankan Kraken live mode, karena network Railway tidak mengalami TLS interception seperti jaringan corporate.

### Prasyarat

- Akun Railway: [railway.app](https://railway.app)
- Repository GitHub yang sudah di-push (branch `main`)
- Telegram Bot Token + Chat ID (dari [@BotFather](https://t.me/BotFather))

### Langkah Deploy

**1. Buat project baru di Railway**

```
Railway Dashboard → New Project → Deploy from GitHub repo
→ Pilih repository ini → Deploy
```

Railway otomatis mendeteksi project Node.js dan menjalankan:
```
npm install → npm run build → npm start
```

**2. Set environment variables di Railway**

Masuk ke Railway → Service → Variables, tambahkan:

| Variable | Value |
|---|---|
| `MARKET_DATA_PROVIDER` | `kraken` |
| `KRAKEN_SYMBOL` | `BTC/USD` |
| `DEFAULT_SYMBOL` | `BTCUSDT` |
| `DEFAULT_TIMEFRAME` | `1m` |
| `DEFAULT_EMA_FAST` | `9` |
| `DEFAULT_EMA_SLOW` | `21` |
| `REDIS_DISABLED` | `true` |
| `POSTGRES_DISABLED` | `true` |
| `TELEGRAM_DISABLED` | `false` |
| `TELEGRAM_BOT_TOKEN` | `<token dari @BotFather>` |
| `TELEGRAM_CHAT_ID` | `<chat id kamu>` |
| `LOG_LEVEL` | `info` |
| `APP_TIMEZONE` | `Asia/Jakarta` |

> **Jangan set `PORT`** — Railway menyediakannya otomatis.

**3. Verifikasi deployment sehat**

Di Railway → Deployments → View Logs, kamu harus melihat log seperti ini:

```
=== Screener App — Live Mode ===
Provider:  Kraken WebSocket v2 (BTC/USD)
Symbol:    BTCUSDT | Timeframe: 1m
EMA:       fast=9 / slow=21
[Telegram] Enabled and configured — alerts will be sent to chatId=-100xxx
[Config]   REDIS_DISABLED=true — using in-memory EMA state and dedup store
[Config]   POSTGRES_DISABLED=true — signal persistence skipped
[Server]   Listening on http://0.0.0.0:PORT
[KrakenFeed] Connecting to wss://ws.kraken.com/v2
[KrakenFeed] WebSocket connected — subscribing to OHLC
[KrakenFeed] Snapshot received — 720 candles (replaying 719 closed)
[Scanner]  EMA initialised — fast=... slow=... relation=above
```

**4. Cek health endpoint**

Di Railway → Service → Settings → kamu bisa set domain publik Railway. Lalu:

```bash
curl https://<your-service>.up.railway.app/health
# → {"status":"ok","ts":"..."}

curl https://<your-service>.up.railway.app/status
# → {"mode":"live","feed":{"provider":"kraken_websocket","wsConnected":true,...}}
```

### Start command

Railway menggunakan `railway.json` yang sudah ada di repo ini:
```json
{
  "deploy": {
    "startCommand": "npm start",
    "healthcheckPath": "/health"
  }
}
```

`npm start` = `node dist/index.js` (compiled output dari `npm run build`).

### Catatan penting

| Hal | Status di Railway |
|---|---|
| Kraken WebSocket | ✅ Tidak ada TLS interception |
| Redis | ❌ Tidak dipakai — in-memory fallback aktif |
| PostgreSQL | ❌ Tidak dipakai — sinyal tidak dipersist |
| Telegram | ✅ Berfungsi penuh |
| `PORT` | ✅ Disediakan otomatis oleh Railway |
| Graceful shutdown | ✅ SIGTERM handler aktif untuk redeploy |
| Auto-restart on crash | ✅ Dikonfigurasi di `railway.json` (ON_FAILURE, max 10x) |

### Re-deploy setelah update kode

Push ke GitHub → Railway otomatis trigger build baru → zero-downtime swap.

```bash
git push origin main
# Railway: build → deploy → health check → swap
```
