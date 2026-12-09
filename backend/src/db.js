import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let client = null;

/**
 * Initialises the database and applies db/schema.sql (idempotent).
 * - DATABASE_URL set  -> node-postgres pool (Supabase / any Postgres)
 * - otherwise         -> PGlite, an embedded real Postgres (zero install)
 */
export async function initDb() {
  if (client) return client;
  const schema = fs.readFileSync(path.join(here, '../db/schema.sql'), 'utf8');

  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const needsSsl = config.isProd || /supabase\.(co|com)/.test(config.databaseUrl);
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
    client = {
      query: async (text, params = []) => (await pool.query(text, params)).rows,
      exec: (text) => pool.query(text),
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const inMemory = config.pgliteDir === 'memory';
    if (!inMemory) fs.mkdirSync(config.pgliteDir, { recursive: true });
    const db = new PGlite(inMemory ? undefined : config.pgliteDir);
    await db.waitReady;
    client = {
      query: async (text, params = []) => (await db.query(text, params)).rows,
      exec: (text) => db.exec(text),
      close: () => db.close(),
    };
  }

  await client.exec(schema);
  return client;
}

export const query = (text, params) => client.query(text, params);
export const closeDb = async () => {
  if (client) await client.close();
  client = null;
};
