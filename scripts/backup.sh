#!/bin/bash
# Saves the database and the uploaded files into backups/<time>. Needs the Docker setup of this folder to be running.
# DATA_KEY is not in the backup. Keep it somewhere else: without it, names and files in the backup cannot be read.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
to=backups/$(date +%Y%m%d-%H%M%S)
mkdir -p "$to"
trap 'echo "The backup failed. Do not use $to" >&2' ERR
docker compose exec -T db pg_dump -U app -Fc ptc >"$to/database.dump"
docker compose exec -T api sh -c 'mkdir -p /data/files && tar -C /data -cf - files' >"$to/files.tar"
# A dump that cannot be listed cannot be restored either.
docker compose exec -T db pg_restore --list <"$to/database.dump" >/dev/null
tar -tf "$to/files.tar" >/dev/null
echo "Saved to $to"
[ -z "$(docker compose exec -T api printenv S3_BUCKET || true)" ] || echo "Uploaded files are in your S3 bucket and are not part of this backup."
