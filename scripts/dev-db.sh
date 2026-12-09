#!/usr/bin/env bash
# Sobe um PostgreSQL local SEM Docker, usando os binários do pacote "embedded-postgres" (instalado com o backend).
# Uso: ./scripts/dev-db.sh start | stop     → postgres://tree@localhost:5432/tree
# Obs.: o PostgreSQL não roda como root; execute com um usuário comum.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ARCH="$(node -p "process.platform + '-' + process.arch")"
BIN="$ROOT/backend/node_modules/@embedded-postgres/$ARCH/native/bin"
DATA="${PGDATA_DIR:-$ROOT/.pgdata}"
[ -x "$BIN/pg_ctl" ] || { echo "Binários não encontrados em $BIN. Rode 'npm install' em backend/ (dependência opcional embedded-postgres)."; exit 1; }
case "${1:-start}" in
  start)
    if [ ! -d "$DATA" ]; then "$BIN/initdb" -D "$DATA" -U tree --auth=trust -E UTF8 >/dev/null; fi
    "$BIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" -o "-p ${PGPORT:-5432} -k /tmp" -w start
    PGPORT="${PGPORT:-5432}" node -e "const{Client}=require('$ROOT/backend/node_modules/pg');(async()=>{const c=new Client({connectionString:'postgres://tree@localhost:'+process.env.PGPORT+'/postgres'});await c.connect();const r=await c.query(\"select 1 from pg_database where datname='tree'\");if(!r.rowCount)await c.query('create database tree');await c.end();})().catch(e=>{console.error(e.message);process.exit(1)})"
    echo "PostgreSQL local em postgres://tree@localhost:${PGPORT:-5432}/tree" ;;
  stop) "$BIN/pg_ctl" -D "$DATA" stop ;;
  *) echo "uso: $0 start|stop"; exit 1 ;;
esac
