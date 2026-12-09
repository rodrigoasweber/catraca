#!/bin/sh
# Gates do projeto: checagem de artefatos + testes automatizados (banco efêmero isolado).
# GATES_PROJECT permite rodar gates em várias worktrees ao mesmo tempo (padrão: catraca-gates).
set -e
cd "$(dirname "$0")/.."
P="${GATES_PROJECT:-catraca-gates}"
echo "== gate 1/2: artefatos (PRD, specs, contratos, estado) =="
node scripts/check-artifacts.mjs
echo "== gate 2/2: testes automatizados (projeto compose $P) =="
status=0
docker compose -p "$P" -f docker-compose.gates.yml up --build --abort-on-container-exit --exit-code-from tests --attach tests tests || status=$?
docker compose -p "$P" -f docker-compose.gates.yml down -v --remove-orphans >/dev/null 2>&1 || true
if [ "$status" -ne 0 ]; then echo "GATES FALHARAM"; exit "$status"; fi
echo "GATES OK"
