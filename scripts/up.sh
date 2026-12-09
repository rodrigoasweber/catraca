#!/bin/sh
# Sobe tudo (Postgres + app), aplica migrações e seed. Um comando, a partir de um clone limpo.
set -e
cd "$(dirname "$0")/.."
docker compose up -d --build --wait
echo ""
echo "Catraca no ar: http://localhost:${APP_PORT:-3000}  (API de parceiros no mesmo endereço)"
