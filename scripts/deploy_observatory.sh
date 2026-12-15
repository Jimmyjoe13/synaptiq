#!/usr/bin/env bash
# Déploiement SynaptiQ Observatory sur l'instance OCI (lecture seule sur la base).
set -euo pipefail
cd /opt/synaptiq-observatory

# 1. .env : reprend la connexion base du conteneur API existant (jamais affichée)
if [ ! -f .env ]; then
  DB=$(docker inspect synaptiq-api --format '{{range .Config.Env}}{{println .}}{{end}}' | grep '^DATABASE_URL=' | cut -d= -f2-)
  TEN=$(docker inspect synaptiq-api --format '{{range .Config.Env}}{{println .}}{{end}}' | grep '^SYNAPTIQ_TENANT=' | cut -d= -f2-)
  printf 'DATABASE_URL=%s\nSYNAPTIQ_TENANT=%s\n' "$DB" "${TEN:-default}" > .env
  chmod 600 .env
fi

# 2. build + lancement
docker compose up -d --build 2>&1 | tail -5

# 3. exposition tailnet : HTTPS 8443 -> web local 8081 (ne touche pas au serve 443 existant)
sudo tailscale serve --bg --https=8443 http://127.0.0.1:8081 || tailscale serve --bg --https=8443 http://127.0.0.1:8081

# 4. vérifications
sleep 3
echo '=== HEALTH ==='
curl -s http://127.0.0.1:8081/health
echo
echo '=== OVERVIEW (extrait) ==='
curl -s http://127.0.0.1:8081/v1/graph/overview | head -c 600
echo
echo '=== INDEX ==='
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/
echo '=== SERVE ==='
tailscale serve status
