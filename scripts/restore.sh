#!/usr/bin/env bash
# Restauração de backup gerado por backup.sh. ATENÇÃO: sobrescreve os dados atuais. Uso: ./scripts/restore.sh arquivo.dump
set -euo pipefail
IN="${1:?informe o arquivo .dump}"
read -r -p "Isto substituirá os dados atuais do banco. Digite RESTAURAR para continuar: " ok; [ "$ok" = "RESTAURAR" ] || exit 1
if [ -n "${DATABASE_URL:-}" ]; then pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "$IN"
else docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$IN"; fi
echo "Restauração concluída. A chave DATA_ENCRYPTION_KEY precisa ser a mesma usada quando o backup foi gerado."
