// Sobe o PostgreSQL embarcado via API Node (cross-platform, TCP) e mantém o processo vivo.
// postgres://tree:tree@localhost:5432/tree
import EmbeddedPostgres from 'embedded-postgres';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const databaseDir = join(__dirname, '.pgdata');

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'tree',
  password: 'tree',
  port: 5432,
  persistent: true,
});

const fs = await import('node:fs');
if (!fs.existsSync(databaseDir)) {
  console.log('initdb em', databaseDir);
  await pg.initialise();
} else {
  console.log('reutilizando cluster existente em', databaseDir);
}
await pg.start();
console.log('PostgreSQL iniciado em postgres://tree:tree@localhost:5432');
try {
  await pg.createDatabase('tree');
  console.log('banco "tree" criado');
} catch (e) {
  console.log('banco "tree" já existe (ok)');
}
console.log('READY');

const shutdown = async () => { try { await pg.stop(); } catch {} process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
setInterval(() => {}, 1 << 30); // mantém vivo
