import 'dotenv/config';
import fs   from 'fs';
import path from 'path';
import { Pool } from 'pg';

async function run(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('❌  DATABASE_URL is not set');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 10_000 });

  try {
    // ── 0. Drop legacy candles_1m table (one-time cleanup) ───────────────────
    await pool.query('DROP TABLE IF EXISTS candles_1m CASCADE;');
    console.log('▶  Dropped legacy candles_1m table (if existed).');

    // ── 1. Apply base schema (CREATE TABLE IF NOT EXISTS — never drops data) ──
    const schemaPath = path.resolve(process.cwd(), 'migrations/schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');
    console.log('▶  Applying schema.sql…');
    await pool.query(sql);
    console.log('✅  Schema applied.');

    // ── 2. Idempotent column migrations ───────────────────────────────────────
    // Append ALTER TABLE lines here when adding new columns in the future.
    // Pattern:  ALTER TABLE <table> ADD COLUMN IF NOT EXISTS <col> <type> <constraints>;
    await pool.query(`
      ALTER TABLE screener_configs
        ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE
    `);
    await pool.query(`
      UPDATE screener_configs
      SET notifications_enabled = TRUE
      WHERE notifications_enabled IS NULL
    `);
    console.log('▶  Column migrations: notifications_enabled applied.');

    await pool.query(`ALTER TABLE screener_configs ADD COLUMN IF NOT EXISTS show_indicators BOOLEAN NOT NULL DEFAULT TRUE`);
    await pool.query(`ALTER TABLE screener_configs ADD COLUMN IF NOT EXISTS show_ohlcv BOOLEAN NOT NULL DEFAULT TRUE`);
    await pool.query(`ALTER TABLE screener_configs ADD COLUMN IF NOT EXISTS show_conditions BOOLEAN NOT NULL DEFAULT TRUE`);
    await pool.query(`ALTER TABLE screener_configs ADD COLUMN IF NOT EXISTS custom_message TEXT`);
    await pool.query(`ALTER TABLE screener_signal_events ADD COLUMN IF NOT EXISTS screener_id INTEGER REFERENCES screener_configs(id) ON DELETE SET NULL`);
    await pool.query(`ALTER TABLE screener_signal_events ADD COLUMN IF NOT EXISTS ohlcv_values JSONB`);
    console.log('▶  Column migrations: notification settings + signal event columns applied.');

    console.log('\n🎉  Done.');
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration runner crashed:', err);
  process.exit(1);
});
