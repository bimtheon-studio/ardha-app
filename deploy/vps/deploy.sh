#!/usr/bin/env bash
# Met en ligne la version du dépôt présente sur le serveur. Usage : deploy/vps/deploy.sh [domaine]
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  domain=${1:?Premier déploiement : deploy.sh <domaine>}
  # Mot de passe de la base tiré sur le serveur : il n'existe nulle part ailleurs.
  (umask 077 && printf 'ARDHA_DOMAIN=%s\nPOSTGRES_PASSWORD=%s\n' "$domain" "$(openssl rand -hex 24)" >.env)
fi

docker compose up -d --build --wait --wait-timeout 180
docker compose ps
