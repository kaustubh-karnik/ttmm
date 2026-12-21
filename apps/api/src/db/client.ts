import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export function createDb(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  return { db: drizzlePg(pool, { schema }), close: () => pool.end() };
}

/**
 * The query-builder type both drivers share. The API is written against this, so tests can
 * use PGlite (in-process Postgres) and production uses node-postgres.
 */
export type Db = ReturnType<typeof createDb>['db'];
