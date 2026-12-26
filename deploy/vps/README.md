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
ailleurs, ou activer la sauvegarde de l'hébergeur. **Restauration non testée.**
