import 'dotenv/config';
import { runBackfillJob } from '../src/jobs/backfillJob';
import { closePool } from '../src/persistence/db';

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

runBackfillJob(SYMBOLS)
  .then(() => closePool())
  .catch((err) => {
    console.error('[Backfill] Fatal:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
