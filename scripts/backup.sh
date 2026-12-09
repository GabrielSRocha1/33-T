#!/usr/bin/env bash
# Backup lógico do banco (formato custom do pg_dump). Uso: ./scripts/backup.sh [arquivo]
# Com Docker Compose:  ./scripts/backup.sh        Sem Docker: DATABASE_URL=postgres://... ./scripts/backup.sh
set -euo pipefail
OUT="${1:-backups/tree-$(date +%Y%m%d-%H%M%S).dump}"; mkdir -p "$(dirname "$OUT")"
if [ -n "${DATABASE_URL:-}" ]; then pg_dump --format=custom --no-owner "$DATABASE_URL" > "$OUT"
else docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$OUT"; fi
echo "Backup gravado em $OUT ($(du -h "$OUT" | cut -f1)). Guarde-o cifrado e fora do servidor."
