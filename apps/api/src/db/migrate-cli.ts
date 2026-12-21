// `npm run db:migrate` (dev) or `node dist/db/migrate-cli.js` (container)
import { loadConfig } from '../config';
import { runMigrations } from './migrate';

const cfg = loadConfig();
runMigrations(cfg.DATABASE_URL)
  .then(() => console.log('Migrations applied'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
