import { query } from '../db';
import { isPostgresEnabled } from '../db';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  display_name: string;
  created_at: Date;
}

export async function createUser(
  email: string,
  passwordHash: string,
  displayName: string,
): Promise<UserRow> {
  const rows = await query<UserRow>(
    `INSERT INTO screener_users (email, password_hash, display_name)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [email.toLowerCase().trim(), passwordHash, displayName.trim()],
  );
  const row = rows[0];
  if (!row) throw new Error('createUser returned no row');
  return row;
}

export async function findByEmail(email: string): Promise<UserRow | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<UserRow>(
    `SELECT * FROM screener_users WHERE email = $1 LIMIT 1`,
    [email.toLowerCase().trim()],
  );
  return rows[0] ?? null;
}

export async function findById(id: number): Promise<UserRow | null> {
  if (!isPostgresEnabled()) return null;
  const rows = await query<UserRow>(
    `SELECT * FROM screener_users WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}
