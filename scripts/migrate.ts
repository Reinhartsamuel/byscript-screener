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
    // ── 1. Apply base schema (CREATE TABLE IF NOT EXISTS — never drops data) ──
    const schemaPath = path.resolve(process.cwd(), 'migrations/schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');
    console.log('▶  Applying schema.sql…');
    await pool.query(sql);
    console.log('✅  Schema applied.');

    // ── 2. Idempotent column migrations ───────────────────────────────────────
    // Append ALTER TABLE lines here when adding new columns in the future.
    // Pattern:  ALTER TABLE <table> ADD COLUMN IF NOT EXISTS <col> <type> <constraints>;
    // Example (do not remove — shows the pattern):
    //   await pool.query(`ALTER TABLE candles_1m ADD COLUMN IF NOT EXISTS my_new_col NUMERIC;`);
    //
    // Current candles_1m columns are final — no ALTERs needed at this time.
    console.log('▶  Column migrations: nothing to apply.');

    console.log('\n🎉  Done.');
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration runner crashed:', err);
  process.exit(1);
});
