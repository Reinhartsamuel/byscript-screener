/**
 * Database migration runner.
 * Runs all SQL migration files in order using the pg client.
 * Does NOT require psql to be installed.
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
];

async function run(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('❌  DATABASE_URL is not set');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 10_000 });

  try {
    // Ensure TimescaleDB extension exists before migration 003
    // (No-op on plain Postgres if extension is not installed — migration 003
    //  will fail gracefully and show a clear error in that case.)
    await pool.query(`CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE`).catch(() => {
      console.warn('⚠️  timescaledb extension not available — migration 003 will be skipped if it fails.');
    });

    for (const file of MIGRATION_FILES) {
      const filePath = path.join(MIGRATIONS_DIR, file);
      if (!fs.existsSync(filePath)) {
        console.warn(`⚠️  Migration file not found, skipping: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(filePath, 'utf-8');
      console.log(`▶  Running ${file}…`);

      try {
        await pool.query(sql);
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
