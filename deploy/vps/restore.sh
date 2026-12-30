#!/usr/bin/env bash
# Remet la base et les fichiers d'une sauvegarde de backup.sh. REMPLACE les données en place.
# Usage : deploy/vps/restore.sh <base-….dump> <fichiers-….tar.gz>
set -euo pipefail
dump=$(realpath "${1:?Usage : restore.sh <base.dump> <fichiers.tar.gz>}")
files=$(realpath "${2:?Usage : restore.sh <base.dump> <fichiers.tar.gz>}")
cd "$(dirname "$0")"
# Lecture préalable : une archive abîmée ne doit rien effacer.
tar -tzf "$files" >/dev/null
docker compose exec -T postgres pg_restore --list <"$dump" >/dev/null

read -r -p "Les données actuelles seront effacées. Taper « restaurer » pour continuer : " answer
[[ $answer == restaurer ]] || { echo "Abandon." >&2; exit 1; }

docker compose stop app
# Base neuve : rien de l'ancien contenu ne survit à la restauration.
docker compose exec -T postgres dropdb -U ardha --force ardha
docker compose exec -T postgres createdb -U ardha -T template0 ardha
docker compose exec -T postgres pg_restore -U ardha -d ardha --exit-on-error <"$dump"
docker compose run --rm --no-deps -T --entrypoint sh app -c 'find /storage -mindepth 1 -delete && tar -xzf - -C /storage' <"$files"
docker compose up -d --wait --wait-timeout 180
echo "Restauration terminée."
