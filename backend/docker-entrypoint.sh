#!/bin/sh
set -e
echo "[entrypoint] aplicando migrações…"
node dist/db/migrate.js
if [ "$SEED_DEMO" = "true" ]; then
  echo "[entrypoint] carregando dados demonstrativos…"
  node dist/db/seed.js
fi
exec node dist/main.js
