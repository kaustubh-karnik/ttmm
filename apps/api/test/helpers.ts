import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config';
import type { Db } from '../src/db/client';
import * as schema from '../src/db/schema';

/**
 * A real Postgres (PGlite, in-process) with the real migrations applied.
 * No Docker needed for tests.
 */
export async function testDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  return { db: db as unknown as Db, client, close: () => client.close() };
}

export const testConfig = loadConfig({ NODE_ENV: 'test' });
