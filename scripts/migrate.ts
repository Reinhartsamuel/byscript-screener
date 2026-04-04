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
    const schemaPath = path.resolve(process.cwd(), 'migrations/schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');

    console.log('▶  Dropping candles_1m (live append-only data, safe to recreate)…');
    await pool.query(`DROP TABLE IF EXISTS candles_1m CASCADE`);

    console.log('▶  Applying schema.sql…');
    await pool.query(sql);
    console.log('✅  Schema applied.');
    console.log('\n🎉  Done.');
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Migration runner crashed:', err);
  process.exit(1);
});
