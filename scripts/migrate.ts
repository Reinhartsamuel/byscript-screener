/**
 * Database migration runner.
 * Runs all SQL migration files in order using the pg client.
 * Tracks applied migrations in a `schema_migrations` table — already-applied
 * files are skipped on subsequent runs, making the runner fully idempotent.
 *
 * Usage:
 *   npx ts-node --transpile-only scripts/migrate.ts
 *   DATABASE_URL=... npx ts-node --transpile-only scripts/migrate.ts
 */

import 'dotenv/config';
import fs   from 'fs';
import path from 'path';
import { Pool } from 'pg';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations');

const MIGRATION_FILES = [
  '001_init.sql',
  '002_users_and_per_user.sql',
  // '003_timescaledb_candles.sql', // disabled — CA tables not needed yet, saves ~400MB storage
  '004_screener_refactor.sql',
  '005_candles_plain.sql',
  '006_candles_add_columns.sql',
];

async function run(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('❌  DATABASE_URL is not set');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 10_000 });

  try {
    // ── Ensure tracking table exists ──────────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅  schema_migrations table ready');

    // ── Load already-applied migrations ───────────────────────────────────────
    const { rows } = await pool.query<{ filename: string }>(
      'SELECT filename FROM schema_migrations',
    );
    const applied = new Set(rows.map((r) => r.filename));

    // ── Ensure TimescaleDB extension exists before migration 003 ─────────────
    await pool.query(`CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE`).catch(() => {
      console.warn('⚠️  timescaledb extension not available — migration 003 will be skipped if it fails.');
    });

    // ── Run each migration ────────────────────────────────────────────────────
    for (const file of MIGRATION_FILES) {
      if (applied.has(file)) {
        console.log(`⏭  ${file} already applied — skipping`);
        continue;
      }

      const filePath = path.join(MIGRATIONS_DIR, file);
      if (!fs.existsSync(filePath)) {
        console.warn(`⚠️  Migration file not found, skipping: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(filePath, 'utf-8');
      console.log(`▶  Running ${file}…`);

      try {
        await pool.query(sql);
        // Record as applied only after success
        await pool.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING',
          [file],
        );
        console.log(`✅  ${file} done`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        // TimescaleDB-specific errors on plain Postgres — skip gracefully
        if (file === '003_timescaledb_candles.sql' && msg.includes('timescaledb')) {
          console.warn(`⚠️  Skipped ${file} (TimescaleDB not available): ${msg}`);
        } else {
          console.error(`❌  Failed on ${file}:`, msg);
          process.exit(1);
        }
      }
    }

    console.log('\n🎉  All migrations complete.');
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration runner crashed:', err);
  process.exit(1);
});
