# Ardha sur notre propre serveur

Une machine Debian ou Ubuntu avec Docker suffit (4 vCPU, 8 Go conseillés). Aucun registre privé ni
jeton : le dépôt est public et les images se construisent sur le serveur.

## Première mise en ligne

1. Créer l'enregistrement DNS `A` du domaine vers l'adresse du serveur ; ouvrir les ports 80 et 443.
2. Installer Docker et son extension Compose.
3. `git clone https://github.com/bimtheon-studio/ardha-app && cd ardha-app`
4. `deploy/vps/deploy.sh ardha.exemple.fr`
5. Créer l'administrateur : `docker compose -f deploy/vps/compose.yaml exec app ardha user:create-admin --email <adresse> --name "<nom>"`

## Mettre à jour

`git pull && deploy/vps/deploy.sh` : les migrations passent au démarrage de l'application.

## Sauvegarder

`deploy/vps/backup.sh`, à lancer chaque nuit par cron. Il écrit sur le serveur : copier le dossier
ailleurs, ou activer la sauvegarde de l'hébergeur.

## Restaurer

`deploy/vps/restore.sh <base-….dump> <fichiers-….tar.gz>` remplace la base et les fichiers par ceux de
la sauvegarde, après confirmation. Essayé le 28/12/2026 sur une pile de test (base de 69 853
parcelles), sans les images construites pour le serveur.

## Derrière le proxy Microsoft Entra

Le proxy porte le certificat et l'authentification : on remplace Caddy par la variante
`compose.proxy.yaml`, avec `ARDHA_DOMAIN` égal au nom public choisi dans Entra.

```sh
export COMPOSE_FILE=compose.yaml:compose.proxy.yaml
deploy/vps/deploy.sh ardha-exemple.msappproxy.net
```

Ne pas ouvrir le port 80 de la machine au-delà du connecteur. **Non essayé de bout en bout.**

## Lecture des règles du PLU (facultative)

Trois lignes dans `deploy/vps/.env`, sur le serveur, puis `./deploy.sh` :

```
LLM_BASE_URL=https://<ressource>.openai.azure.com/openai/v1
LLM_MODEL=<nom du déploiement Azure>
LLM_API_KEY=<clé, collée à la main : jamais dans git>
```

Seul le texte du règlement, public, est envoyé au modèle. Les études déjà calculées sont à relancer.
