import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'path';
import { db, pool } from './db';

migrate(db, { migrationsFolder: join(__dirname, '..', '..', 'drizzle') })
  .then(() => { console.log('[migrate] migrações aplicadas com sucesso'); return pool.end(); })
  .catch((e) => { console.error('[migrate] falha:', e); process.exit(1); });
