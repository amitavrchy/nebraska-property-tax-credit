#!/bin/bash
# Puts a backup made by backup.sh back. Everything saved since that backup is lost.
# Use: scripts/restore.sh backups/20261226-120000 --yes
set -euo pipefail
cd "$(dirname "$0")/.."
from=${1:-}
[ -f "$from/database.dump" ] && [ -f "$from/files.tar" ] || { echo "Give the folder of a backup, for example: scripts/restore.sh backups/20261226-120000 --yes" >&2; exit 1; }
[ "${2:-}" = --yes ] || { echo "This replaces the current database and files with $from. Add --yes to go ahead." >&2; exit 1; }
docker compose exec -T db pg_restore --list <"$from/database.dump" >/dev/null
tar -tf "$from/files.tar" >/dev/null
docker compose stop api
# One transaction: if anything fails, the database stays as it was.
docker compose exec -T db pg_restore -U app -d ptc --clean --if-exists --no-owner --single-transaction <"$from/database.dump"
docker compose run --rm -T --no-deps api sh -c 'rm -rf /data/files && tar -C /data -xf -' <"$from/files.tar"
# Brings an older backup up to date with the current code, then starts the API.
docker compose up -d
echo "Restored from $from"
