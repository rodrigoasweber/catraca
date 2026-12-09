#!/bin/sh
# Derruba tudo o que o up iniciou (containers e rede). O volume do banco é mantido.
set -e
cd "$(dirname "$0")/.."
docker compose down --remove-orphans
