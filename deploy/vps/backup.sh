#!/usr/bin/env bash
# Sauvegarde de la base et des fichiers, 14 jours gardés. Usage : deploy/vps/backup.sh [dossier]
set -euo pipefail
cd "$(dirname "$0")"
dir=${1:-/var/backups/ardha}
stamp=$(date +%Y%m%d-%H%M%S)
umask 077
mkdir -p "$dir"
docker compose exec -T postgres pg_dump -U ardha -Fc ardha >"$dir/base-$stamp.dump"
docker compose exec -T app tar -C /storage -czf - . >"$dir/fichiers-$stamp.tar.gz"
find "$dir" -type f -mtime +14 -delete
