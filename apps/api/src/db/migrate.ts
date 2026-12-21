import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { createDb } from './client';

/** `drizzle/` next to where the API runs (apps/api in dev, /app in the container). Override with MIGRATIONS_DIR. */
export const migrationsFolder = path.resolve(process.env.MIGRATIONS_DIR ?? 'drizzle');

export async function runMigrations(databaseUrl: string, folder = migrationsFolder) {
  const { db, close } = createDb(databaseUrl);
  try {
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await close();
  }
}
