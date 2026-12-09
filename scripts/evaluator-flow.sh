#!/bin/sh
# Fluxo do avaliador (proposal.txt) automatizado.
#   sh scripts/evaluator-flow.sh          → passos 2–16 contra o ambiente de pé (npm run up antes)
#   sh scripts/evaluator-flow.sh --full   → sobe, roda 2–16, e faz o passo 17 (gates, down, checagens, up, login da seed)
set -e
cd "$(dirname "$0")/.."
WEB="${WEB:-http://localhost:${APP_PORT:-3000}}"
export WEB API="${API:-$WEB}" KEY="${KEY:-catraca-parceiro-2026}"

if [ "$1" = "--full" ]; then
  npm run up
fi

node scripts/evaluator-flow.mjs

if [ "$1" = "--full" ]; then
  echo "== passo 17 =="
  npm run gates
  npm run down
  left=$(docker ps -q --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME:-catraca}" | wc -l | tr -d ' ')
  [ "$left" = "0" ] && echo "OK    [17] nenhum container do projeto rodando" || { echo "FALHA [17] $left container(s) ainda rodando"; exit 1; }
  if curl -s -m 3 -o /dev/null "$WEB/health"; then echo "FALHA [17] porta ainda responde"; exit 1; else echo "OK    [17] porta do produto não responde"; fi
  npm run up
  code=$(curl -s -o /dev/null -w "%{http_code}" -d "email=org.a@catraca.dev&password=catraca123" "$WEB/login")
  [ "$code" = "302" ] && echo "OK    [17] subiu de novo e a seed continua funcionando" || { echo "FALHA [17] login da seed: $code"; exit 1; }
fi
