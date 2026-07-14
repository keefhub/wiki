#!/usr/bin/env bash
# Stops the Runbook Assistant stack. Pass -v to also remove volumes (clears
# Ollama models and wiki data).
set -euo pipefail

cd "$(dirname "$0")/.."

DOCKER_DESKTOP_BIN="/mnt/c/Program Files/Docker/Docker/resources/bin"
if ! command -v docker &>/dev/null && [[ -d "$DOCKER_DESKTOP_BIN" ]]; then
  export PATH="$PATH:$DOCKER_DESKTOP_BIN"
fi

if [[ "${1:-}" == "-v" ]]; then
  echo "==> Stopping stack and removing volumes..."
  docker compose down -v
else
  echo "==> Stopping stack..."
  docker compose down
fi
